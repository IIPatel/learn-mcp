import type { Identity } from "./types";
import type { ImportRow, ImportMessage } from "./imports";

type QueueMessage = {
  body: unknown;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};
type QueueBatch = { queue: string; messages: readonly QueueMessage[] };
type QueueTenant = { role: string } | null;
type ImportRepository = {
  belongsToUser(importId: string): Promise<boolean>;
  failRows(importId: string, rows: ImportRow[], reason: string, status?: "refused" | "failed"): Promise<void>;
  process(rows: ImportRow[], importId: string): Promise<void>;
};
type QueueContext = { tenant: QueueTenant; connectionString: string };
type QueueConsumerDependencies = {
  resolveContext(orgId: string, userId: string): Promise<QueueContext>;
  createRepository(connectionString: string, identity: Identity): ImportRepository;
};

function isImportMessage(value: unknown): value is ImportMessage {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<ImportMessage>;
  return typeof payload.importId === "string" && payload.importId.length > 0 &&
    !!payload.tenant && typeof payload.tenant.orgId === "string" &&
    typeof payload.tenant.userId === "string" && typeof payload.tenant.requestId === "string" &&
    Array.isArray(payload.rows) && payload.rows.length > 0 &&
    payload.rows.every((row) => !!row && Number.isInteger(row.rowNumber) &&
      typeof row.customerId === "string" && typeof row.productId === "string" &&
      (row.quantity === null || typeof row.quantity === "number") && typeof row.orderDate === "string");
}

/** Queue processing is separated from Cloudflare bindings so its authorization and failure paths are testable. */
export async function consumeImportQueueBatch(
  batch: QueueBatch,
  dependencies: QueueConsumerDependencies,
): Promise<void> {
  const deadLetter = batch.queue === "learn-mcp-step-12-order-imports-dlq";
  for (const message of batch.messages) {
    try {
      if (!isImportMessage(message.body)) throw new Error("Invalid order-import queue message.");
      const payload = message.body;
      const { tenant, connectionString } = await dependencies.resolveContext(
        payload.tenant.orgId,
        payload.tenant.userId,
      );
      const identity: Identity = {
        userId: payload.tenant.userId,
        organizationId: payload.tenant.orgId,
        role: tenant?.role ?? "revoked",
      };
      const imports = dependencies.createRepository(connectionString, identity);
      const belongsToUser = await imports.belongsToUser(payload.importId);
      if (!belongsToUser) {
        console.error(JSON.stringify({ event: "order_import_rejected", reason: "import_owner_mismatch" }));
      } else if (deadLetter) {
        await imports.failRows(
          payload.importId,
          payload.rows,
          "This batch exceeded the queue retry limit and was moved to the dead-letter queue.",
        );
      } else if (!tenant) {
        await imports.failRows(
          payload.importId,
          payload.rows,
          "Import refused because the initiating user is no longer a member of this company.",
          "refused",
        );
      } else if (!["admin", "administrator", "owner"].includes(tenant.role)) {
        await imports.failRows(
          payload.importId,
          payload.rows,
          "Import refused because the initiating user's current role no longer permits order imports.",
          "refused",
        );
      } else {
        await imports.process(payload.rows, payload.importId);
      }
      message.ack();
    } catch (error) {
      console.error(JSON.stringify({
        event: "order_import_batch_retry",
        queue: deadLetter ? "dead-letter" : "primary",
        errorName: error instanceof Error ? error.name : "UnknownError",
      }));
      message.retry({ delaySeconds: 10 });
    }
  }
}
