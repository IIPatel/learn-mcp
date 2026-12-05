import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BUSINESS_QUESTIONS, getBusinessQuestionSql } from "../src/sales";

const source = readFileSync(new URL("../src/sales.ts", import.meta.url), "utf8");
const matrix = readFileSync(new URL("./rls-matrix.sql", import.meta.url), "utf8");

function methodBody(method: string): string {
  const start = source.indexOf(`async ${method}(`);
  expect(start, `Missing repository method: ${method}`).toBeGreaterThanOrEqual(0);
  const nextMethod = source.indexOf("\n    async ", start + 1);
  return source.slice(start, nextMethod < 0 ? source.length : nextMethod);
}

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

describe("separate query security check", () => {
  it("keeps list_orders scoped and correlates product filters by tenant", () => {
    const body = methodBody("listOrders");
    expect(body).toMatch(/o\.org_id=\$\{identity\.organizationId\}/);
    expect(body).toContain("pi.org_id=o.org_id");
  });

  it("keeps every summary branch tenant-scoped", () => {
    const body = methodBody("getSummary");
    expect(body.match(/org_id=\$\{identity\.organizationId\}/g)).toHaveLength(3);
  });

  it("scopes customer/product lookups and order writes to the verified tenant", () => {
    const body = methodBody("createOrder");
    expect(body).toContain("customers WHERE org_id=${identity.organizationId}");
    expect(body).toContain("products WHERE org_id=${identity.organizationId}");
    expect(body).toContain("(${identity.organizationId},");
  });

  it("keeps the database matrix capable of detecting a missing WITH CHECK policy", () => {
    expect(matrix).toContain("policy_record.with_check IS NULL");
    expect(matrix).toContain("policy_record.with_check");
  });
});

describe("tenant transaction boundary", () => {
  it.each(["describe", "answer", "listOrders", "getSummary", "createOrder"])(
    "%s executes inside forTenant",
    (method) => expect(methodBody(method)).toContain("forTenant(async (tx)"),
  );

  it("sets tenant context transaction-locally from the verified identity", () => {
    expect(source).toContain("set_config('app.tenant_id', ${identity.organizationId}, true)");
  });
});
