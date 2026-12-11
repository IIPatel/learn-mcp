import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { tenantObjectName } from "../src/tenant";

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
  it("rejects changing the customer within an active draft", async () => {
    const object = exports.UserState.getByName("test:customer:" + crypto.randomUUID());
    await object.addToDraft("customer-1","product-1",1);
    let message = "";
    try { await object.addToDraft("customer-2","product-2",1); } catch (error) { message = error instanceof Error ? error.message : String(error); }
    expect(message).toMatch(/already belongs/);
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
  it("clears a draft on explicit clear", async () => {
    const object = exports.UserState.getByName("test:clear:" + crypto.randomUUID());
    await object.addToDraft("customer-1","product-1",1);
    expect(await object.clearDraft()).toEqual({cleared:true});
    expect(await object.viewDraft()).toBeNull();
  });
});

describe("write-tool rate-limit enforcement", () => {
  it("rate limits add_to_draft itself", async () => {
    const object = exports.UserState.getByName("test:limit-add:" + crypto.randomUUID());
    for (let i = 0; i < 20; i++) expect((await object.consumeWriteCall()).allowed).toBe(true);
    await expect(object.addToDraft("customer-1", "product-1", 1)).rejects.toThrow(/RATE_LIMITED/);
  });

  it("rate limits clear_draft itself", async () => {
    const object = exports.UserState.getByName("test:limit-clear:" + crypto.randomUUID());
    for (let i = 0; i < 20; i++) expect((await object.consumeWriteCall()).allowed).toBe(true);
    await expect(object.clearDraft()).rejects.toThrow(/RATE_LIMITED/);
  });

  it("rate limits submit_draft before attempting submission", async () => {
    const object = exports.UserState.getByName("test:limit-submit:" + crypto.randomUUID());
    await object.addToDraft("customer-1", "product-1", 1);
    for (let i = 0; i < 19; i++) expect((await object.consumeWriteCall()).allowed).toBe(true);
    await expect(object.prepareSubmit()).rejects.toThrow(/RATE_LIMITED/);
  });
});
