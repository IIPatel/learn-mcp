import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import postgres from "postgres";
import type { Identity } from "./types";
import type { TenantEnvelope, IsolationTier } from "./tenant";
import { canResumeTask } from "./tasks";

type Params = { reportId: string; tenant: TenantEnvelope; tier: IsolationTier; fromDate?: string; toDate?: string; requiresConfirmation?: boolean };
type Env = {
  AUTH_DB: D1Database;
  HYPERDRIVE_SHARED: Hyperdrive;
  HYPERDRIVE_ENTERPRISE: Hyperdrive;
};
type SaleLine = {
  order_id: string; order_date: string; customer_id: string; customer_name: string;
  product_id: string; product_name: string; quantity: number; unit_price: string;
};
type ApprovalEvent = { approverUserId: string; approvedAt: string };
export type PublicationAuthorization = { starterStillMember: boolean; approverStillAdmin: boolean };

/** Re-read current membership after the approval event, immediately before publication. */
export async function recheckPublicationAuthorization(
  authDb: D1Database,
  organizationId: string,
  starterUserId: string,
  approverUserId: string,
): Promise<PublicationAuthorization> {
  const [starterMember, approver] = await Promise.all([
    authDb.prepare("SELECT role FROM member WHERE userId=? AND organizationId=? LIMIT 1")
      .bind(starterUserId, organizationId).first<{ role: string }>(),
    authDb.prepare("SELECT role FROM member WHERE userId=? AND organizationId=? LIMIT 1")
      .bind(approverUserId, organizationId).first<{ role: string }>(),
  ]);
  return {
    starterStillMember: !!starterMember,
    approverStillAdmin: !!approver && ["admin", "administrator", "owner"].includes(approver.role),
  };
}

export function canPublishReport(authorization: PublicationAuthorization): boolean {
  return authorization.starterStillMember && authorization.approverStillAdmin;
}


export function createReportRepository(connectionString: string, identity: Identity) {
  const db = postgres(connectionString, { max: 2, prepare: false, idle_timeout: 20, connect_timeout: 10 });
  async function tenantQuery<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return db.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${identity.organizationId}, true)`;
      return fn(tx);
    }) as unknown as Promise<T>;
  }
  return {
    async get(reportId: string) {
      return tenantQuery(async (tx) => {
        const rows = await tx`SELECT org_id AS "orgId", report_id AS "reportId", user_id AS "userId", status, current_step AS "currentStep", report, error
          FROM report_jobs WHERE org_id=${identity.organizationId} AND report_id=${reportId} LIMIT 1`;
        return rows[0] as {orgId:string;reportId:string;userId:string;status:string;currentStep:string;report:unknown;error:string|null}|undefined;
      });
    },
  };
}

export class GenerateSalesReportWorkflow extends WorkflowEntrypoint<Env, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { reportId, tenant, tier } = event.payload;
    const starter = await step.do("verify-report-starter", async () => {
      const member = await this.env.AUTH_DB.prepare(
        "SELECT role FROM member WHERE userId=? AND organizationId=? LIMIT 1",
      ).bind(tenant.userId, tenant.orgId).first<{role:string}>();
      if (!member) throw new NonRetryableError("The report starter is no longer a member of this company.");
      return { role: member.role };
    });
    const connection = tier === "enterprise" ? this.env.HYPERDRIVE_ENTERPRISE : this.env.HYPERDRIVE_SHARED;
    if (!connection?.connectionString) throw new NonRetryableError("The tenant database route is unavailable.");
    const db = postgres(connection.connectionString, { max: 2, prepare: false, idle_timeout: 20, connect_timeout: 10 });
    const identity: Identity = { userId: tenant.userId, organizationId: tenant.orgId, role: starter.role };
    await step.do("initialize-report-job", async () => db.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
      await tx`INSERT INTO report_jobs (org_id,report_id,user_id,status,current_step,updated_at)
        VALUES (${tenant.orgId},${reportId},${tenant.userId},'running','initializing',now())
        ON CONFLICT (org_id,report_id) DO NOTHING`;
      return { initialized: true };
    }));
    const reportEnd = event.payload.toDate ?? event.timestamp.toISOString().slice(0, 10);
    const since = event.payload.fromDate ?? new Date(event.timestamp.getTime() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (event.payload.requiresConfirmation) {
      await step.do("mark-task-input-required", async () => db.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
        await tx`UPDATE mcp_tasks SET status='input_required',status_message='Waiting for confirmation to run a report covering more than 12 months.',input_requests=${JSON.stringify({
          confirm_report: { method: "elicitation/create", params: { mode: "form", message: `This report covers ${since} through ${reportEnd}, more than 12 months. Confirm that you want to run this larger report.`, requestedSchema: { type: "object", properties: { confirmed: { type: "boolean", title: "Run this report?" } }, required: ["confirmed"] } } }
        })}::jsonb,updated_at=now()
          WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId} AND status='working'`;
      }));
      const confirmation = await step.waitForEvent<{ confirmed: boolean; userId: string; orgId: string }>("wait-for-report-confirmation", { type: "task_confirmation", timeout: "7 days" });
      const currentMember = await step.do("recheck-task-starter-after-confirmation", async () =>
        this.env.AUTH_DB.prepare("SELECT id FROM member WHERE userId=? AND organizationId=? LIMIT 1")
          .bind(tenant.userId, tenant.orgId).first<{ id: string }>()
      );
      if (!canResumeTask(!!currentMember, confirmation.payload.userId === tenant.userId && confirmation.payload.orgId === tenant.orgId)) {
        await step.do("cancel-task-after-membership-removal", async () => db.begin(async (tx) => {
          await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
          await tx`UPDATE mcp_tasks SET status='cancelled',status_message='Cancelled because the starter's membership or task ownership could not be revalidated.',input_requests=NULL,updated_at=now()
            WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId}`;
        }));
        throw new NonRetryableError("Task cancelled because the starter is no longer a member of this company.");
      }
      if (!confirmation.payload.confirmed) {
        await step.do("cancel-unconfirmed-report", async () => db.begin(async (tx) => {
          await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
          await tx`UPDATE mcp_tasks SET status='cancelled',status_message='The user declined the larger report.',input_requests=NULL,updated_at=now()
            WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId}`;
        }));
        throw new NonRetryableError("The user declined the larger report.");
      }
      await step.do("resume-task-after-confirmation", async () => db.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
        await tx`UPDATE mcp_tasks SET status='working',status_message='Confirmation received. Generating the sales report.',input_requests=NULL,updated_at=now()
          WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId}`;
      }));
    }
    const monthly = new Map<string, {orders:Set<string>;revenue:number}>();
    const products = new Map<string, {name:string;units:number;revenue:number}>();
    const customers = new Map<string, {name:string;orders:Set<string>;revenue:number}>();
    let offset = 0, page = 0, totalLines = 0;
    while (true) {
      const lines = await step.do("read-sales-page-" + page, { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" }, timeout: "2 minutes" }, async () => {
        return db.begin(async (tx) => {
          await tx`SELECT set_config('app.tenant_id', ${identity.organizationId}, true)`;
          return tx`
            SELECT o.order_id,o.order_date::text AS order_date,o.customer_id,c.full_name AS customer_name,
                   p.product_id,p.product_name,i.quantity,i.unit_price::text AS unit_price
            FROM orders o
            JOIN order_items i USING(org_id,order_id)
            JOIN customers c USING(org_id,customer_id)
            JOIN products p USING(org_id,product_id)
            WHERE o.org_id=${tenant.orgId} AND o.order_date >= ${since}::date AND o.order_date <= ${reportEnd}::date
            ORDER BY o.order_date,o.order_id,p.product_id
            LIMIT 500 OFFSET ${offset}
          `;
        });
      }) as unknown as SaleLine[];
      if (!lines.length) break;
      totalLines += lines.length;
      for (const line of lines) {
        const month = String(line.order_date).slice(0,7);
        const amount = Number(line.quantity) * Number(line.unit_price);
        const m = monthly.get(month) ?? {orders:new Set<string>(),revenue:0};
        m.orders.add(line.order_id); m.revenue += amount; monthly.set(month,m);
        const p = products.get(line.product_id) ?? {name:line.product_name,units:0,revenue:0};
        p.units += Number(line.quantity); p.revenue += amount; products.set(line.product_id,p);
        const c = customers.get(line.customer_id) ?? {name:line.customer_name,orders:new Set<string>(),revenue:0};
        c.orders.add(line.order_id); c.revenue += amount; customers.set(line.customer_id,c);
      }
      offset += lines.length; page += 1;
      await step.do("record-report-progress-" + page, async () => db.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
        await tx`UPDATE report_jobs SET current_step=${"read_page_" + page},updated_at=now()
          WHERE org_id=${tenant.orgId} AND report_id=${reportId} AND user_id=${tenant.userId} AND status='running'`;
        await tx`UPDATE mcp_tasks SET status_message=${"Read " + totalLines + " sales lines across " + page + " pages."},updated_at=now()
          WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId} AND status='working'`;
        return { page, totalLines };
      }));
      if (page >= 100) throw new NonRetryableError("The report exceeded 50,000 order lines. Narrow the reporting window or run a smaller report.");
      if (lines.length < 500) break;
    }
    const report = {
      period: { from: since, to: reportEnd },
      totals: {
        orderLines: totalLines,
        revenue: Number([...monthly.values()].reduce((sum,v)=>sum+v.revenue,0).toFixed(2)),
        orders: [...monthly.values()].reduce((sum,v)=>sum+v.orders.size,0),
      },
      monthly: [...monthly.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([month,v])=>({month,orders:v.orders.size,revenue:Number(v.revenue.toFixed(2))})),
      products: [...products.entries()].map(([productId,v])=>({productId,productName:v.name,unitsSold:v.units,revenue:Number(v.revenue.toFixed(2))})).sort((a,b)=>b.revenue-a.revenue).slice(0,50),
      customers: [...customers.entries()].map(([customerId,v])=>({customerId,customerName:v.name,orders:v.orders.size,revenue:Number(v.revenue.toFixed(2))})).sort((a,b)=>b.revenue-a.revenue).slice(0,50),
    };
    await step.do("save-report-for-approval", { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" }, timeout: "2 minutes" }, async () => {
      return db.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
        await tx`INSERT INTO report_jobs (org_id,report_id,user_id,status,current_step,report,updated_at)
          VALUES (${tenant.orgId},${reportId},${tenant.userId},'awaiting_approval','awaiting_approval',${JSON.stringify(report)}::jsonb,now())
          ON CONFLICT (org_id,report_id) DO UPDATE SET status='awaiting_approval',current_step='awaiting_approval',report=EXCLUDED.report,error=NULL,updated_at=now()
          WHERE report_jobs.user_id=EXCLUDED.user_id`;
        await tx`UPDATE mcp_tasks SET status_message='Report generated; awaiting manager approval before publication.',updated_at=now()
          WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId} AND status='working'`;
        return { saved: true };
      });
    });
    let approval: ApprovalEvent;
    try {
      const approvalEvent = await step.waitForEvent<ApprovalEvent>("wait-for-manager-approval", { type: "report_approval", timeout: "7 days" });
      approval = approvalEvent.payload;
    } catch {
      await step.do("mark-approval-expired", async () => db.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
        await tx`UPDATE report_jobs SET status='expired',current_step='approval_expired',error='Approval was not received within seven days.',updated_at=now()
          WHERE org_id=${tenant.orgId} AND report_id=${reportId} AND user_id=${tenant.userId}`;
      }));
      throw new NonRetryableError("The report approval window expired.");
    }
    const authorization = await step.do("recheck-approver-and-starter", async () =>
      recheckPublicationAuthorization(this.env.AUTH_DB, tenant.orgId, tenant.userId, approval.approverUserId)
    );
    if (!canPublishReport(authorization)) {
      await step.do("refuse-publication-after-revocation", async () => db.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
        await tx`UPDATE report_jobs SET status='refused',current_step='authorization_recheck',error='Publication refused because the starter or approver no longer has the required company membership.',updated_at=now()
          WHERE org_id=${tenant.orgId} AND report_id=${reportId}`;
      }));
      throw new NonRetryableError("Publication refused: the starter or approver no longer has the required company membership.");
    }
    await step.do("publish-approved-report", { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" }, timeout: "2 minutes" }, async () => db.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
      await tx`UPDATE report_jobs SET status='published',current_step='published',approved_by=${approval.approverUserId},published_at=now(),updated_at=now()
        WHERE org_id=${tenant.orgId} AND report_id=${reportId} AND user_id=${tenant.userId} AND status='awaiting_approval'`;
      return { published: true };
    }));
    await step.do("mark-mcp-task-completed", async () => db.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenant.orgId}, true)`;
      await tx`UPDATE mcp_tasks SET status='completed',status_message='The sales report was published successfully.',
        result=${JSON.stringify({ content: [{ type: "text", text: "Sales report published successfully." }], structuredContent: { reportId, status: "published", report } })}::jsonb,
        input_requests=NULL,updated_at=now()
        WHERE org_id=${tenant.orgId} AND task_id=${reportId} AND user_id=${tenant.userId}`;
    }));
    await db.end();
    return { reportId, status: "published" };
  }
}
