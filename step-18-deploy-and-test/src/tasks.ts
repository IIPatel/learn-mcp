import { withTenantTransaction } from "./tenant";
import postgres from "postgres";
import type { Identity } from "./types";

export const TASKS_EXTENSION_ID = "io.modelcontextprotocol/tasks";
export type TaskStatus = "working" | "input_required" | "completed" | "cancelled" | "failed";
export type StoredTask = {
  orgId: string; taskId: string; userId: string; status: TaskStatus;
  statusMessage: string | null; inputRequests: Record<string, unknown> | null;
  result: unknown; error: unknown; createdAt: string; updatedAt: string;
};

export function clientSupportsTasks(meta: unknown): boolean {
  if (!meta || typeof meta !== "object") return false;
  const root = meta as Record<string, unknown>;
  const capabilities = root["io.modelcontextprotocol/clientCapabilities"];
  if (!capabilities || typeof capabilities !== "object") return false;
  const extensions = (capabilities as Record<string, unknown>).extensions;
  if (!extensions || typeof extensions !== "object") return false;
  const taskCapability = (extensions as Record<string, unknown>)[TASKS_EXTENSION_ID];
  return !!taskCapability && typeof taskCapability === "object" && !Array.isArray(taskCapability);
}

export function canAccessTask(task: Pick<StoredTask, "orgId" | "userId"> | null, identity: Identity): boolean {
  return !!task && task.orgId === identity.organizationId && task.userId === identity.userId;
}

export function taskStatusFromWorkflow(status: string): TaskStatus | null {
  if (["queued", "running", "paused", "waiting", "waitingForPause", "rollingBack"].includes(status)) return "working";
  if (status === "complete") return "completed";
  if (status === "terminated") return "cancelled";
  if (status === "errored" || status === "unknown") return "failed";
  return null;
}

export function createTaskHandle(taskId: string, now = new Date()): Record<string, unknown> {
  return {
    resultType: "task", taskId, status: "working",
    createdAt: now.toISOString(), lastUpdatedAt: now.toISOString(),
    ttlMs: 7 * 24 * 60 * 60 * 1000, pollIntervalMs: 3000,
    statusMessage: "Sales report Workflow started.",
  };
}

export function taskGetResult(task: StoredTask): Record<string, unknown> {
  const result: Record<string, unknown> = {
    resultType: "complete", taskId: task.taskId, status: task.status,
    createdAt: task.createdAt, lastUpdatedAt: task.updatedAt,
    ttlMs: 7 * 24 * 60 * 60 * 1000, pollIntervalMs: 3000,
  };
  if (task.statusMessage) result.statusMessage = task.statusMessage;
  if (task.status === "input_required" && task.inputRequests) result.inputRequests = task.inputRequests;
  if (task.status === "completed") result.result = task.result;
  if (task.status === "failed") result.error = task.error ?? { code: -32603, message: "The task failed." };
  return result;
}

export function reportConfirmationRequest(fromDate: string, toDate: string): Record<string, unknown> {
  return {
    confirm_report: {
      method: "elicitation/create",
      params: {
        mode: "form",
        message: `This report covers ${fromDate} through ${toDate}, more than 12 months. Confirm that you want to run this larger report.`,
        requestedSchema: {
          type: "object",
          properties: { confirmed: { type: "boolean", title: "Run this report?" } },
          required: ["confirmed"],
        },
      },
    },
  };
}

export function readConfirmation(inputResponses: unknown): boolean | null {
  if (!inputResponses || typeof inputResponses !== "object") return null;
  const response = (inputResponses as Record<string, unknown>).confirm_report;
  if (!response || typeof response !== "object") return null;
  const value = response as Record<string, unknown>;
  if (value.action === "decline" || value.action === "cancel") return false;
  if (value.action !== "accept" || !value.content || typeof value.content !== "object") return null;
  const confirmed = (value.content as Record<string, unknown>).confirmed;
  return typeof confirmed === "boolean" ? confirmed : null;
}

export function createTaskRepository(connectionString: string, identity: Identity) {
  const db = postgres(connectionString, { max: 2, prepare: false, idle_timeout: 20, connect_timeout: 10 });
  async function tenantQuery<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return withTenantTransaction(db, identity.organizationId, async (tx) => {
      return fn(tx);
    }) as unknown as Promise<T>;
  }
  return {
    async create(taskId: string, statusMessage = "Sales report Workflow started.") {
      return tenantQuery(async (tx) => {
        await tx`INSERT INTO mcp_tasks (org_id,task_id,user_id,status,status_message)
          VALUES (${identity.organizationId},${taskId},${identity.userId},'working',${statusMessage})`;
      });
    },
    async get(taskId: string): Promise<StoredTask | null> {
      return tenantQuery(async (tx) => {
        const rows = await tx`SELECT org_id AS "orgId",task_id AS "taskId",user_id AS "userId",status,
          status_message AS "statusMessage",input_requests AS "inputRequests",result,error,
          created_at AS "createdAt",updated_at AS "updatedAt"
          FROM mcp_tasks WHERE org_id=${identity.organizationId} AND task_id=${taskId}
          AND user_id=${identity.userId} LIMIT 1`;
        return (rows[0] as StoredTask | undefined) ?? null;
      });
    },
    async setStatus(taskId: string, status: TaskStatus, statusMessage: string, fields: { inputRequests?: unknown; result?: unknown; error?: unknown } = {}) {
      return tenantQuery(async (tx) => {
        await tx`UPDATE mcp_tasks SET status=${status},status_message=${statusMessage},
          input_requests=${fields.inputRequests === undefined ? null : JSON.stringify(fields.inputRequests)}::jsonb,
          result=${fields.result === undefined ? null : JSON.stringify(fields.result)}::jsonb,
          error=${fields.error === undefined ? null : JSON.stringify(fields.error)}::jsonb,
          updated_at=now()
          WHERE org_id=${identity.organizationId} AND task_id=${taskId} AND user_id=${identity.userId}`;
      });
    },
    async close() { await db.end(); },
  };
}

export function canResumeTask(starterStillMember: boolean, eventMatchesStarter: boolean): boolean {
  return starterStillMember && eventMatchesStarter;
}

export async function terminateTaskWorkflow(
  workflow: { get(id: string): Promise<{ terminate(options?: { rollback?: boolean }): Promise<void> }> },
  taskId: string,
): Promise<void> {
  const instance = await workflow.get(taskId);
  await instance.terminate();
}
