import postgres from "postgres";
import type { Identity } from "./types";
import { insertOutboxEvent } from "./events";

export const BUSINESS_QUESTIONS = [
  "monthly_revenue", "top_products", "best_customers", "revenue_by_category",
  "order_count", "average_order_value", "top_cities", "monthly_orders",
  "repeat_customers", "recent_orders",
] as const;
export type BusinessQuestion = typeof BUSINESS_QUESTIONS[number];

const questionSql: Record<BusinessQuestion, string> = {
  monthly_revenue: "SELECT date_trunc('month',o.order_date)::date AS month,sum(i.quantity*i.unit_price)::numeric(12,2) AS revenue FROM orders o JOIN order_items i USING(org_id,order_id) WHERE o.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY 1 ORDER BY 1 DESC LIMIT 12",
  top_products: "SELECT p.product_name,sum(i.quantity)::int AS units_sold,sum(i.quantity*i.unit_price)::numeric(12,2) AS revenue FROM order_items i JOIN products p USING(org_id,product_id) JOIN orders o USING(org_id,order_id) WHERE i.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY p.product_name ORDER BY revenue DESC LIMIT 10",
  best_customers: "SELECT c.full_name,c.email,sum(i.quantity*i.unit_price)::numeric(12,2) AS spend,count(DISTINCT o.order_id)::int AS orders FROM customers c JOIN orders o USING(org_id,customer_id) JOIN order_items i USING(org_id,order_id) WHERE c.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY c.customer_id,c.full_name,c.email ORDER BY spend DESC LIMIT 10",
  revenue_by_category: "SELECT c.category_name,sum(i.quantity*i.unit_price)::numeric(12,2) AS revenue FROM categories c JOIN products p USING(org_id,category_id) JOIN order_items i USING(org_id,product_id) JOIN orders o USING(org_id,order_id) WHERE c.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY c.category_name ORDER BY revenue DESC",
  order_count: "SELECT count(*)::int AS orders FROM orders WHERE org_id=$1 AND ($2::date IS NULL OR order_date >= $2)",
  average_order_value: "SELECT round(avg(total),2) AS average_order_value FROM (SELECT o.order_id,sum(i.quantity*i.unit_price) AS total FROM orders o JOIN order_items i USING(org_id,order_id) WHERE o.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY o.order_id) t",
  top_cities: "SELECT c.city,count(DISTINCT o.order_id)::int AS orders,sum(i.quantity*i.unit_price)::numeric(12,2) AS revenue FROM customers c JOIN orders o USING(org_id,customer_id) JOIN order_items i USING(org_id,order_id) WHERE c.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY c.city ORDER BY revenue DESC",
  monthly_orders: "SELECT date_trunc('month',order_date)::date AS month,count(*)::int AS orders FROM orders WHERE org_id=$1 AND ($2::date IS NULL OR order_date >= $2) GROUP BY 1 ORDER BY 1 DESC LIMIT 12",
  repeat_customers: "SELECT c.full_name,c.email,count(DISTINCT o.order_id)::int AS orders FROM customers c JOIN orders o USING(org_id,customer_id) WHERE c.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY c.customer_id,c.full_name,c.email HAVING count(DISTINCT o.order_id)>1 ORDER BY orders DESC LIMIT 20",
  recent_orders: "SELECT o.order_id,o.order_date,c.full_name,sum(i.quantity*i.unit_price)::numeric(12,2) AS total FROM orders o JOIN customers c USING(org_id,customer_id) JOIN order_items i USING(org_id,order_id) WHERE o.org_id=$1 AND ($2::date IS NULL OR o.order_date >= $2) GROUP BY o.order_id,o.order_date,c.full_name ORDER BY o.order_date DESC LIMIT 20",
};

export function getCustomerLookupSql(): string {
  return "SELECT customer_id AS \"customerId\", full_name AS \"fullName\", email, city FROM customers WHERE org_id=$1 AND (position(lower($2) in lower(full_name)) > 0 OR position(lower($2) in lower(email)) > 0) ORDER BY CASE WHEN lower(full_name)=lower($2) THEN 0 ELSE 1 END, full_name LIMIT $3";
}

export function getBusinessQuestionSql(question: BusinessQuestion): string {
  return questionSql[question];
}

export type OrderFilters = {
  fromDate?: string | null;
  toDate?: string | null;
  customerId?: string | null;
  productId?: string | null;
  limit?: number;
  cursor?: string | null;
};
export type NewOrder = { customerId: string; items: Array<{ productId: string; quantity: number }>; orderId?: string };
export type SummaryGroup = "month" | "product" | "customer";

function encodeCursor(date: string, id: string): string {
  return btoa(JSON.stringify({ date, id })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function decodeCursor(value?: string | null): { date: string; id: string } | null {
  if (!value) return null;
  try {
    const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed = JSON.parse(raw) as { date?: unknown; id?: unknown };
    if (typeof parsed.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.date) || typeof parsed.id !== "string") return null;
    return { date: parsed.date, id: parsed.id };
  } catch { return null; }
}

export function createSalesRepository(connectionString: string, identity: Identity) {
  const db = postgres(connectionString, { max: 5, prepare: false, idle_timeout: 20, connect_timeout: 10 });

  async function forTenant<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return db.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${identity.organizationId}, true)`;
      return fn(tx);
    }) as unknown as Promise<T>;
  }

  return {
    async describe() {
      return forTenant(async (tx) => ({
        columns: await tx`SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY(${[ "customers", "categories", "products", "orders", "order_items" ]}::text[]) ORDER BY table_name,ordinal_position`,
        keys: await tx`SELECT conrelid::regclass::text AS table_name,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace AND conrelid::regclass::text=ANY(${[ "customers", "categories", "products", "orders", "order_items" ]}::text[]) ORDER BY table_name,conname`,
      }));
    },

    async answer(question: BusinessQuestion, since: string | null) {
      return forTenant(async (tx) => tx.unsafe(questionSql[question], [identity.organizationId, since]));
    },

    async listOrders(filters: OrderFilters) {
      const limit = Math.min(Math.max(filters.limit ?? 20, 1), 50);
      const cursor = decodeCursor(filters.cursor);
      if (filters.cursor && !cursor) throw new Error("Invalid page cursor");
      return forTenant(async (tx) => {
        const rows = await tx`
          SELECT o.order_id,o.order_date::text AS order_date,c.full_name AS customer_name,
                 COALESCE(sum(i.quantity*i.unit_price),0)::numeric(12,2)::text AS total
          FROM orders o
          JOIN customers c USING(org_id,customer_id)
          LEFT JOIN order_items i USING(org_id,order_id)
          WHERE o.org_id=${identity.organizationId}
            AND (${filters.fromDate ?? null}::date IS NULL OR o.order_date >= ${filters.fromDate ?? null}::date)
            AND (${filters.toDate ?? null}::date IS NULL OR o.order_date <= ${filters.toDate ?? null}::date)
            AND (${filters.customerId ?? null}::text IS NULL OR o.customer_id=${filters.customerId ?? null})
            AND (${filters.productId ?? null}::text IS NULL OR EXISTS (
              SELECT 1 FROM order_items pi WHERE pi.org_id=o.org_id AND pi.order_id=o.order_id AND pi.product_id=${filters.productId ?? null}
            ))
            AND (${cursor?.date ?? null}::date IS NULL OR (o.order_date,o.order_id) < (${cursor?.date ?? null}::date,${cursor?.id ?? null}::text))
          GROUP BY o.org_id,o.order_id,o.order_date,c.full_name
          ORDER BY o.order_date DESC,o.order_id DESC
          LIMIT ${limit + 1}
        `;
        const hasMore = rows.length > limit;
        const page = rows.slice(0, limit);
        const last = page.at(-1) as { order_date: string; order_id: string } | undefined;
        return { orders: page, nextCursor: hasMore && last ? encodeCursor(last.order_date, last.order_id) : null };
      });
    },

    async getSummary(groupBy: SummaryGroup, since: string | null) {
      return forTenant(async (tx) => {
        if (groupBy === "month") return tx`
          SELECT date_trunc('month',o.order_date)::date AS period,
                 count(DISTINCT o.order_id)::int AS orders,
                 sum(i.quantity*i.unit_price)::numeric(12,2)::text AS revenue
          FROM orders o JOIN order_items i USING(org_id,order_id)
          WHERE o.org_id=${identity.organizationId} AND (${since}::date IS NULL OR o.order_date >= ${since}::date)
          GROUP BY 1 ORDER BY 1 DESC LIMIT 12
        `;
        if (groupBy === "product") return tx`
          SELECT p.product_id,p.product_name,sum(i.quantity)::int AS units_sold,
                 sum(i.quantity*i.unit_price)::numeric(12,2)::text AS revenue
          FROM products p JOIN order_items i USING(org_id,product_id) JOIN orders o USING(org_id,order_id)
          WHERE p.org_id=${identity.organizationId} AND (${since}::date IS NULL OR o.order_date >= ${since}::date)
          GROUP BY p.product_id,p.product_name ORDER BY sum(i.quantity*i.unit_price) DESC LIMIT 20
        `;
        return tx`
          SELECT c.customer_id,c.full_name,count(DISTINCT o.order_id)::int AS orders,
                 sum(i.quantity*i.unit_price)::numeric(12,2)::text AS revenue
          FROM customers c JOIN orders o USING(org_id,customer_id) JOIN order_items i USING(org_id,order_id)
          WHERE c.org_id=${identity.organizationId} AND (${since}::date IS NULL OR o.order_date >= ${since}::date)
          GROUP BY c.customer_id,c.full_name ORDER BY sum(i.quantity*i.unit_price) DESC LIMIT 20
        `;
      });
    },


    async getCompanySettings() {
      return forTenant(async (tx) => {
        const rows = await tx`SELECT currency, fiscal_year_start AS "fiscalYearStart", sales_threshold::text AS "salesThreshold" FROM company_settings WHERE org_id=${identity.organizationId} LIMIT 1`;
        return rows[0] ?? { currency: "USD", fiscalYearStart: 1, salesThreshold: "1000.00" };
      });
    },

    async updateCompanySettings(input: { currency?: string; fiscalYearStart?: number; salesThreshold?: number }) {
      return forTenant(async (tx) => {
        const current = await tx`SELECT currency, fiscal_year_start AS "fiscalYearStart", sales_threshold::text AS "salesThreshold" FROM company_settings WHERE org_id=${identity.organizationId} LIMIT 1`;
        const prior = current[0] ?? { currency: "USD", fiscalYearStart: 1, salesThreshold: "1000.00" };
        const currency = input.currency ?? String(prior.currency);
        const fiscalYearStart = input.fiscalYearStart ?? Number(prior.fiscalYearStart);
        const salesThreshold = input.salesThreshold ?? Number(prior.salesThreshold);
        await tx`INSERT INTO company_settings (org_id,currency,fiscal_year_start,sales_threshold,updated_at)
          VALUES (${identity.organizationId},${currency},${fiscalYearStart},${salesThreshold},now())
          ON CONFLICT (org_id) DO UPDATE SET currency=EXCLUDED.currency,fiscal_year_start=EXCLUDED.fiscal_year_start,sales_threshold=EXCLUDED.sales_threshold,updated_at=now()`;
        return { currency, fiscalYearStart, salesThreshold: String(salesThreshold) };
      });
    },

    async getCompanyPlaybook() {
      return forTenant(async (tx) => {
        const rows = await tx`SELECT sales_target::text AS "salesTarget", product_terms AS "productTerms", sign_off_steps AS "signOffSteps"
          FROM company_playbook WHERE org_id=${identity.organizationId} LIMIT 1`;
        return rows[0] ?? { salesTarget: "10000.00", productTerms: "No additional product terms configured.", signOffSteps: "Company administrator approval required for exceptions." };
      });
    },

    async updateCompanyPlaybook(input: { salesTarget?: number; productTerms?: string; signOffSteps?: string }) {
      return forTenant(async (tx) => {
        const priorRows = await tx`SELECT sales_target::text AS "salesTarget", product_terms AS "productTerms", sign_off_steps AS "signOffSteps"
          FROM company_playbook WHERE org_id=${identity.organizationId} LIMIT 1`;
        const prior = priorRows[0] ?? { salesTarget: "10000.00", productTerms: "No additional product terms configured.", signOffSteps: "Company administrator approval required for exceptions." };
        const salesTarget = input.salesTarget ?? Number(prior.salesTarget);
        const productTerms = input.productTerms ?? String(prior.productTerms);
        const signOffSteps = input.signOffSteps ?? String(prior.signOffSteps);
        await tx`INSERT INTO company_playbook (org_id,sales_target,product_terms,sign_off_steps,updated_at)
          VALUES (${identity.organizationId},${salesTarget},${productTerms},${signOffSteps},now())
          ON CONFLICT (org_id) DO UPDATE SET sales_target=EXCLUDED.sales_target,product_terms=EXCLUDED.product_terms,sign_off_steps=EXCLUDED.sign_off_steps,updated_at=now()`;
        return { salesTarget: String(salesTarget), productTerms, signOffSteps };
      });
    },

    async findCustomersByName(name: string, limit = 10) {
      const needle = name.trim();
      if (needle.length < 2) throw new Error("Enter at least two characters of the customer's name.");
      return forTenant(async (tx) => tx.unsafe(getCustomerLookupSql(), [identity.organizationId, needle, Math.min(Math.max(limit, 1), 20)]));
    },

    async createOrder(input: NewOrder) {
      if (input.items.length < 1 || input.items.length > 25) throw new Error("An order must contain between 1 and 25 items");
      return forTenant(async (tx) => {
        const customer = await tx`SELECT customer_id,full_name FROM customers WHERE org_id=${identity.organizationId} AND customer_id=${input.customerId} LIMIT 1`;
        if (!customer.length) throw new Error("Customer not found");
        const orderId = input.orderId ?? crypto.randomUUID();
        // Serialize monthly threshold evaluation for this company so concurrent
        // orders cannot both announce the same threshold crossing.
        await tx`SELECT pg_advisory_xact_lock(hashtext(${identity.organizationId}), hashtext(to_char(CURRENT_DATE,'YYYY-MM')))`;
        const thresholdRows = await tx`SELECT sales_threshold::text AS threshold, currency FROM company_settings WHERE org_id=${identity.organizationId} LIMIT 1`;
        const threshold = Number((thresholdRows[0] as {threshold?:string}|undefined)?.threshold ?? "1000.00");
        const currency = String((thresholdRows[0] as {currency?:string}|undefined)?.currency ?? "USD");
        if (input.orderId) {
          const existing = await tx`SELECT customer_id FROM orders WHERE org_id=${identity.organizationId} AND order_id=${orderId} LIMIT 1`;
          if (existing.length) {
            if (String((existing[0] as { customer_id: string }).customer_id) !== input.customerId) throw new Error("Idempotency conflict: draft ID belongs to another customer.");
            const existingLines = await tx`SELECT product_id AS "productId", quantity, unit_price::text AS "unitPrice" FROM order_items WHERE org_id=${identity.organizationId} AND order_id=${orderId} ORDER BY line_no`;
            const same = existingLines.length === input.items.length && existingLines.every((line, index) => String((line as {productId:string}).productId) === input.items[index].productId && Number((line as {quantity:number}).quantity) === input.items[index].quantity);
            if (!same) throw new Error("Idempotency conflict: draft ID was submitted with different items.");
            return { orderId, customerId: input.customerId, items: existingLines.map((line) => { const row = line as unknown as {productId:unknown;quantity:unknown;unitPrice:unknown}; return { productId: String(row.productId), quantity: Number(row.quantity), unitPrice: String(row.unitPrice) }; }), status: "created" as const };
          }
        }
        await tx`INSERT INTO orders (org_id,order_id,customer_id,order_date) VALUES (${identity.organizationId},${orderId},${input.customerId},CURRENT_DATE)`;
        const lines: Array<{ productId: string; quantity: number; unitPrice: string }> = [];
        for (let index = 0; index < input.items.length; index++) {
          const item = input.items[index];
          const product = await tx`SELECT catalog_price::text AS price FROM products WHERE org_id=${identity.organizationId} AND product_id=${item.productId} LIMIT 1`;
          if (!product.length) throw new Error("Product not found");
          const unitPrice = String((product[0] as { price: string }).price);
          await tx`INSERT INTO order_items (org_id,order_id,line_no,product_id,quantity,unit_price) VALUES (${identity.organizationId},${orderId},${index + 1},${item.productId},${item.quantity},${unitPrice})`;
          lines.push({ productId: item.productId, quantity: item.quantity, unitPrice });
        }
        const orderTotal = lines.reduce((sum, line) => sum + Number(line.unitPrice) * line.quantity, 0);
        const customerName = String((customer[0] as {full_name?:string}).full_name ?? "Customer");
        await insertOutboxEvent(tx, identity.organizationId, "order.created", {
          orderId, total: orderTotal.toFixed(2), currency, customerName,
        });
        const monthlyRows = await tx`SELECT date_trunc('month',CURRENT_DATE)::date::text AS month,
          COALESCE(sum(i.quantity*i.unit_price),0)::numeric(14,2)::text AS total
          FROM orders o JOIN order_items i USING(org_id,order_id)
          WHERE o.org_id=${identity.organizationId}
            AND o.order_date >= date_trunc('month',CURRENT_DATE)::date
            AND o.order_date < (date_trunc('month',CURRENT_DATE) + interval '1 month')::date`;
        const monthTotal = Number((monthlyRows[0] as {total:string}).total);
        const priorTotal = monthTotal - orderTotal;
        if (threshold > 0 && priorTotal < threshold && monthTotal >= threshold) {
          await insertOutboxEvent(tx, identity.organizationId, "sales.threshold_reached", {
            month: String((monthlyRows[0] as {month:string}).month).slice(0,7),
            total: monthTotal.toFixed(2), threshold: threshold.toFixed(2), currency,
          });
        }
        const orderTotal = lines.reduce((sum, line) => sum + Number(line.unitPrice) * line.quantity, 0);
        const customerName = String((customer[0] as {full_name?:string}).full_name ?? "Customer");
        // The outbox write shares this transaction: a rollback removes both the
        // order and its event, while an event can never precede the order commit.
        await insertOutboxEvent(tx, identity.organizationId, "order.created", {
          orderId, total: orderTotal.toFixed(2), currency, customerName,
        });
        const monthlyRows = await tx`SELECT date_trunc('month',CURRENT_DATE)::date::text AS month,
          COALESCE(sum(i.quantity*i.unit_price),0)::numeric(14,2)::text AS total
          FROM orders o JOIN order_items i USING(org_id,order_id)
          WHERE o.org_id=${identity.organizationId}
            AND o.order_date >= date_trunc('month',CURRENT_DATE)::date
            AND o.order_date < (date_trunc('month',CURRENT_DATE) + interval '1 month')::date`;
        const monthTotal = Number((monthlyRows[0] as {total:string}).total);
        const priorTotal = monthTotal - orderTotal;
        if (threshold > 0 && priorTotal < threshold && monthTotal >= threshold) {
          await insertOutboxEvent(tx, identity.organizationId, "sales.threshold_reached", {
            month: String((monthlyRows[0] as {month:string}).month).slice(0,7),
            total: monthTotal.toFixed(2), threshold: threshold.toFixed(2), currency,
          });
        }
        return { orderId, customerId: input.customerId, items: lines, status: "created" as const };
      });
    },
  };
}

/** Read-only connectivity check used by the deployment smoke test. Returns no business data. */
export async function verifyDatabaseConnection(connectionString: string) {
  const db = postgres(connectionString, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    const rows = await db`
      SELECT current_database() AS database,
             current_user AS role,
             to_regclass('public.orders') IS NOT NULL AS has_orders_table,
             to_regclass('public.mcp_tasks') IS NOT NULL AS has_tasks_table,
             to_regclass('public.report_jobs') IS NOT NULL AS has_report_jobs_table
    `;
    return rows[0];
  } finally {
    await db.end({ timeout: 2 });
  }
}
