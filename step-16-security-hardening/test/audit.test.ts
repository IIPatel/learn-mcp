import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";

describe("Step 16 company-scoped security audit", () => {
  it("shows events from all company members only to that company's audit namespace", async () => {
    const suffix = crypto.randomUUID();
    const companyA = exports.TenantAudit.getByName("test:company-a:" + suffix);
    const companyB = exports.TenantAudit.getByName("test:company-b:" + suffix);
    const now = Date.now();
    await companyA.record("company-a", "user-a", "create_order", "success", now);
    await companyA.record("company-a", "user-b", "remove_member", "error", now + 1);
    await companyB.record("company-b", "user-c", "create_order", "success", now + 2);
    const events = await companyA.list("company-a", 10);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ orgId: "company-a", userId: "user-b", toolName: "remove_member", outcome: "error" });
    expect(await companyA.list("company-b", 10)).toHaveLength(0);
    expect(JSON.stringify(events)).not.toContain("customerName");
    expect(events[0]).not.toHaveProperty("arguments");
    expect(events[0]).not.toHaveProperty("accessToken");
  });
});
