import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { tenantObjectName } from "../src/tenant";
import type { BusinessEvent } from "../src/events";

describe("UserState Durable Object", () => {
  it("isolates the same user ID across companies", () => {
    expect(tenantObjectName({orgId:"company-a",userId:"same-user"})).not.toBe(tenantObjectName({orgId:"company-b",userId:"same-user"}));
  });
  it("persists drafts across calls and merges matching product lines", async () => {
    const object = exports.UserState.getByName("test:draft:" + crypto.randomUUID());
    const first = await object.addToDraft("customer-1","product-1",2);
    const second = await object.addToDraft("customer-1","product-1",3);
    expect(second.draftId).toBe(first.draftId);
    expect(second.items).toEqual([{productId:"product-1",quantity:5}]);
    expect((await object.viewDraft())?.items[0].quantity).toBe(5);
  });
  it("allows exactly twenty simultaneous writes in one minute", async () => {
    const object = exports.UserState.getByName("test:limit:" + crypto.randomUUID());
    const results = await Promise.all(Array.from({length:25}, () => object.consumeWriteCall()));
    expect(results.filter(result => result.allowed)).toHaveLength(20);
    expect(results.filter(result => !result.allowed)).toHaveLength(5);
  });
  it("rejects the twenty-first write and reports the reset time", async () => {
    const object = exports.UserState.getByName("test:limit-error:" + crypto.randomUUID());
    for (let i=0;i<20;i++) expect((await object.consumeWriteCall()).allowed).toBe(true);
    const result = await object.consumeWriteCall();
    expect(result.allowed).toBe(false);
    expect(result.retryAt).toBeGreaterThan(Date.now());
  });

  it("stores member subscriptions and deduplicates queue redelivery", async () => {
    const object = exports.UserState.getByName("org:company-a:user:member-1");
    await object.subscribeEvent("company-a","member-1","order.created",{});
    const event: BusinessEvent = {
      orgId:"company-a", userId:"actor-2", requestId:"req-1", eventId:"evt-dedupe-1",
      name:"order.created", timestamp:new Date().toISOString(),
      data:{orderId:"order-1",total:"10.00",currency:"USD",customerName:"Customer"},
    };
    expect(await object.deliverEvent(event)).toEqual({delivered:true,duplicate:false});
    expect(await object.deliverEvent(event)).toEqual({delivered:false,duplicate:true});
    expect(await object.listRecentEvents(10)).toHaveLength(1);
  });
  it("does not deliver an event from another company into this member's state", async () => {
    const object = exports.UserState.getByName("org:company-a:user:member-2");
    await object.subscribeEvent("company-a","member-2","order.created",{});
    const event: BusinessEvent = {
      orgId:"company-b", userId:"actor-b", requestId:"req-b", eventId:"evt-other-company",
      name:"order.created", timestamp:new Date().toISOString(),
      data:{orderId:"order-2",total:"20.00",currency:"USD",customerName:"Customer"},
    };
    expect(await object.deliverEvent(event)).toEqual({delivered:false,duplicate:false});
    expect(await object.listRecentEvents(10)).toHaveLength(0);
  });

  it("persists the last monthly sales threshold delivered to this member", async () => {
    const object = exports.UserState.getByName("org:company-a:user:threshold-member");
    await object.subscribeEvent("company-a","threshold-member","sales.threshold_reached",{});
    const event: BusinessEvent = {
      orgId:"company-a", userId:"actor-a", requestId:"req-threshold", eventId:"evt-threshold",
      name:"sales.threshold_reached", timestamp:new Date().toISOString(),
      data:{month:"2026-12",total:"1250.00",threshold:"1000.00",currency:"USD"},
    };
    expect(await object.deliverEvent(event)).toEqual({delivered:true,duplicate:false});
    expect(await object.lastThresholdSent("2026-12")).toMatchObject({
      month:"2026-12",threshold:"1000.00",total:"1250.00",eventId:"evt-threshold",
    });
  });
  it("consumes each confirmation nonce only once and refuses expired confirmations", async () => {
    const object = exports.UserState.getByName("test:confirmation:" + crypto.randomUUID());
    const nonce = crypto.randomUUID();
    expect(await object.consumeConfirmationNonce(nonce, Date.now() + 60_000)).toBe(true);
    expect(await object.consumeConfirmationNonce(nonce, Date.now() + 60_000)).toBe(false);
    expect(await object.consumeConfirmationNonce(crypto.randomUUID(), Date.now() - 1)).toBe(false);
  });
  it("records an audit trail without storing tool arguments or secrets", async () => {
    const object = exports.UserState.getByName("test:audit:" + crypto.randomUUID());
    await object.recordAudit("company-a", "user-a", "create_order", "success");
    await object.recordAudit("company-a", "user-a", "remove_member", "error");
    const events = await object.listAudit(10);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ toolName: "remove_member", outcome: "error" });
    expect(JSON.stringify(events)).not.toContain("password");
  });
  it("clears a draft on explicit clear", async () => {
    const object = exports.UserState.getByName("test:clear:" + crypto.randomUUID());
    await object.addToDraft("customer-1","product-1",1);
    expect(await object.clearDraft()).toEqual({cleared:true});
    expect(await object.viewDraft()).toBeNull();
  });
});

describe("write-tool rate-limit counter", () => {
  it("denies the twenty-first write while allowing the first twenty", async () => {
    const object = exports.UserState.getByName("test:limit-all-writes:" + crypto.randomUUID());
    const results = await Promise.all(Array.from({ length: 25 }, () => object.consumeWriteCall()));
    expect(results.filter(result => result.allowed)).toHaveLength(20);
    expect(results.filter(result => !result.allowed)).toHaveLength(5);
  });
});
