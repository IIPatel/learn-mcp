import { describe, expect, it } from "vitest";
import { canDeliverEvent, insertOutboxEvent, isDuplicateEvent, validateWebhookTarget, EVENT_NAMES, encodeEventCursor, decodeEventCursor, type BusinessEvent } from "../src/events";

const event: BusinessEvent = {
  orgId: "company-a", userId: "actor-a", requestId: "request-1",
  eventId: "evt_1", name: "order.created", timestamp: "2026-12-12T00:00:00.000Z",
  data: { orderId: "order-1", total: "42.00", currency: "USD", customerName: "Alex" },
};

describe("MCP business event isolation and delivery", () => {
  it("uses postgres.js json() helper to bind an object as JSONB exactly once", async () => {
    const captured: unknown[] = [];
    let serializedValue: unknown;
    const fakeTx = Object.assign(
      ((strings: TemplateStringsArray, ...values: unknown[]) => {
        captured.push(...values);
        return Promise.resolve([]);
      }),
      {
        json: (value: unknown) => {
          serializedValue = value;
          return value;
        },
      },
    ) as unknown as Parameters<typeof insertOutboxEvent>[0];
    const payload = { orderId: "order-1", total: "32.00", currency: "USD", customerName: "Amina Khan" };
    await insertOutboxEvent(fakeTx, { orgId: "company-a", userId: "actor-a", requestId: "request-2" }, "order.created", payload);
    expect(serializedValue).toEqual(payload);
    expect(typeof serializedValue).toBe("object");
    expect(captured.at(-1)).toEqual(payload);
  });
  it("round-trips opaque cursors and rejects malformed cursors", () => {
    const cursor = { timestamp: 1797033600000, eventId: "evt_123" };
    expect(decodeEventCursor(encodeEventCursor(cursor))).toEqual(cursor);
    expect(() => decodeEventCursor("not-a-cursor")).toThrow();
  });
  it("defines only the two documented business event types", () => {
    expect(EVENT_NAMES).toEqual(["order.created", "sales.threshold_reached"]);
  });
  it("fans a company event out to members of that company, not other companies", () => {
    expect(canDeliverEvent(event, { orgId: "company-a", userId: "member-b", name: "order.created", arguments: {} })).toBe(true);
    expect(canDeliverEvent(event, { orgId: "company-b", userId: "member-c", name: "order.created", arguments: {} })).toBe(false);
    expect(canDeliverEvent(event, { orgId: "company-a", userId: "member-b", name: "sales.threshold_reached", arguments: {} })).toBe(false);
  });
  it("applies subscription filters before delivery", () => {
    expect(canDeliverEvent(event, { orgId: "company-a", userId: "member-b", name: "order.created", arguments: { orderId: "order-1" } })).toBe(true);
    expect(canDeliverEvent(event, { orgId: "company-a", userId: "member-b", name: "order.created", arguments: { orderId: "order-2" } })).toBe(false);
  });
  it("uses the stable event ID to identify duplicate queue deliveries", () => {
    expect(isDuplicateEvent("evt_1", new Set(["evt_1"]))).toBe(true);
    expect(isDuplicateEvent("evt_2", new Set(["evt_1"]))).toBe(false);
  });
  it("accepts HTTPS DNS hosts and rejects local, plaintext and IP-literal webhook targets", () => {
    expect(validateWebhookTarget("https://hooks.example.com/events").hostname).toBe("hooks.example.com");
    for (const url of ["http://hooks.example.com", "https://localhost/callback", "https://127.0.0.1/callback", "https://service.internal/callback", "https://[::1]/callback"]) {
      expect(() => validateWebhookTarget(url)).toThrow();
    }
  });
});
