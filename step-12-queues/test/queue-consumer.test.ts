import { describe, expect, it, vi } from "vitest";
import { consumeImportQueueBatch } from "../src/queue-consumer";
import type { ImportRow } from "../src/imports";
import type { Identity } from "../src/types";

const payload = {
  importId: "11111111-1111-4111-8111-111111111111",
  tenant: { orgId: "org-a", userId: "user-a", requestId: "request-a" },
  rows: [{ rowNumber: 2, customerId: "cus-1", productId: "prd-1", quantity: 1, orderDate: "2026-12-01" }],
};
function message(body: unknown = payload) {
  return { body, ack: vi.fn(), retry: vi.fn() };
}
function harness(role: string | null = "admin") {
  const failRows = vi.fn(async (_id: string, _rows: ImportRow[], _reason: string, _status?: "refused" | "failed") => {});
  const process = vi.fn(async (_rows: ImportRow[], _id: string) => {});
  const belongsToUser = vi.fn(async () => true);
  const createRepository = vi.fn((_connection: string, _identity: Identity) => ({ belongsToUser, failRows, process }));
  const resolveContext = vi.fn(async () => ({
    tenant: role ? { role } : null,
    connectionString: "postgres://isolated-test",
  }));
  return { dependencies: { resolveContext, createRepository }, failRows, process, belongsToUser, createRepository, resolveContext };
}

describe("Step 12 queue consumer contract", () => {
  it("re-checks current membership and refuses remaining work after revocation", async () => {
    const h = harness(null);
    const msg = message();
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [msg] }, h.dependencies);
    expect(h.failRows).toHaveBeenCalledWith(payload.importId, payload.rows, expect.stringMatching(/no longer a member/), "refused");
    expect(h.process).not.toHaveBeenCalled();
    expect(msg.ack).toHaveBeenCalledOnce();
    expect(msg.retry).not.toHaveBeenCalled();
  });

  it("refuses later batches when membership is revoked after an earlier batch was accepted", async () => {
    let membershipActive = true;
    const failRows = vi.fn(async (_id: string, _rows: ImportRow[], _reason: string, _status?: "refused" | "failed") => {});
    const process = vi.fn(async (_rows: ImportRow[], _id: string) => {});
    const dependencies = {
      resolveContext: async () => ({
        tenant: membershipActive ? { role: "admin" } : null,
        connectionString: "postgres://isolated-test",
      }),
      createRepository: () => ({
        belongsToUser: async () => true,
        failRows,
        process,
      }),
    };
    const firstBatch = message();
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [firstBatch] }, dependencies);
    expect(process).toHaveBeenCalledOnce();
    expect(firstBatch.ack).toHaveBeenCalledOnce();

    membershipActive = false;
    const remainingBatch = message({
      ...payload,
      rows: [{ ...payload.rows[0], rowNumber: 3 }],
    });
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [remainingBatch] }, dependencies);

    expect(process).toHaveBeenCalledOnce();
    expect(failRows).toHaveBeenCalledWith(
      payload.importId,
      [{ ...payload.rows[0], rowNumber: 3 }],
      expect.stringMatching(/no longer a member/),
      "refused",
    );
    expect(remainingBatch.ack).toHaveBeenCalledOnce();
  });

  it("routes retry-exhausted messages to row-level failure records through the DLQ consumer", async () => {
    const h = harness("admin");
    const msg = message();
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports-dlq", messages: [msg] }, h.dependencies);
    expect(h.failRows).toHaveBeenCalledWith(payload.importId, payload.rows, expect.stringMatching(/exceeded the queue retry limit/));
    expect(h.process).not.toHaveBeenCalled();
    expect(msg.ack).toHaveBeenCalledOnce();
  });

  it("retries transient repository failures instead of acknowledging the message", async () => {
    const h = harness("admin");
    h.process.mockRejectedValueOnce(new Error("temporary database outage"));
    const msg = message();
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [msg] }, h.dependencies);
    expect(msg.retry).toHaveBeenCalledWith({ delaySeconds: 10 });
    expect(msg.ack).not.toHaveBeenCalled();
  });

  it("acknowledges an owner-mismatched import without writing its rows", async () => {
    const h = harness("admin");
    h.belongsToUser.mockResolvedValueOnce(false);
    const msg = message();
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [msg] }, h.dependencies);
    expect(h.process).not.toHaveBeenCalled();
    expect(h.failRows).not.toHaveBeenCalled();
    expect(msg.ack).toHaveBeenCalledOnce();
  });

  it("reprocesses a redelivery through the repository idempotency boundary", async () => {
    const processedRows = new Set<number>();
    const process = vi.fn(async (rows: ImportRow[]) => {
      for (const row of rows) processedRows.add(row.rowNumber);
    });
    const dependencies = {
      resolveContext: async () => ({ tenant: { role: "admin" }, connectionString: "postgres://isolated-test" }),
      createRepository: () => ({
        belongsToUser: async () => true,
        failRows: async () => {},
        process,
      }),
    };
    const first = message(), redelivery = message();
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [first] }, dependencies);
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [redelivery] }, dependencies);
    expect(process).toHaveBeenCalledTimes(2);
    expect(processedRows.size).toBe(1);
    expect(first.ack).toHaveBeenCalledOnce();
    expect(redelivery.ack).toHaveBeenCalledOnce();
  });

  it("retries malformed messages rather than trusting an incomplete tenant envelope", async () => {
    const h = harness("admin");
    const msg = message({ ...payload, tenant: { orgId: "org-a" } });
    await consumeImportQueueBatch({ queue: "learn-mcp-step-12-order-imports", messages: [msg] }, h.dependencies);
    expect(h.resolveContext).not.toHaveBeenCalled();
    expect(msg.retry).toHaveBeenCalledWith({ delaySeconds: 10 });
    expect(msg.ack).not.toHaveBeenCalled();
  });
});
