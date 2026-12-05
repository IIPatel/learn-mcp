import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BUSINESS_QUESTIONS, getBusinessQuestionSql } from "../src/sales";

describe("fixed tenant-scoped sales query allowlist", () => {
  it("exposes exactly ten named business questions", () => {
    expect(BUSINESS_QUESTIONS).toHaveLength(10);
    expect(new Set(BUSINESS_QUESTIONS).size).toBe(10);
  });

  it.each(BUSINESS_QUESTIONS)("%s uses the tenant parameter and no caller-provided SQL", (question) => {
    const sql = getBusinessQuestionSql(question);
    expect(sql).toContain("org_id=$1");
    expect(sql).toContain("$2");
    expect(sql).not.toMatch(/;|--|\/\*/);
  });

  it("joins tenant-owned entities using tenant-aware composite keys", () => {
    for (const question of BUSINESS_QUESTIONS) {
      const sql = getBusinessQuestionSql(question);
      if (/\bJOIN\b/i.test(sql)) expect(sql).toMatch(/USING\s*\(org_id\s*,/i);
    }
  });
});

describe("tenant transaction boundary", () => {
  const source = readFileSync(new URL("../src/sales.ts", import.meta.url), "utf8");

  it.each(["describe", "answer", "listOrders", "getSummary", "createOrder"])("%s executes inside forTenant", (method) => {
    const start = source.indexOf(`async ${method}(`);
    expect(start, `Missing repository method: ${method}`).toBeGreaterThanOrEqual(0);
    const nextMethod = source.indexOf("\n    async ", start + 1);
    const body = source.slice(start, nextMethod < 0 ? source.length : nextMethod);
    expect(body).toContain("forTenant(async (tx)");
  });

  it("sets tenant context transaction-locally from the verified identity", () => {
    expect(source).toContain("set_config('app.tenant_id', ${identity.organizationId}, true)");
  });
});
