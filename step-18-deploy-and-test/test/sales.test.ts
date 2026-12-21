import { describe, expect, it } from "vitest";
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

describe("customer lookup query", () => {
  it("returns internal customer IDs while scoping every lookup to the authenticated company", async () => {
    const { getCustomerLookupSql } = await import("../src/sales");
    const sql = getCustomerLookupSql();
    expect(sql).toContain("customer_id AS \"customerId\"");
    expect(sql).toContain("org_id=$1");
    expect(sql).toContain("lower(full_name)");
    expect(sql).toContain("lower(email)");
    expect(sql).toContain("LIMIT $3");
    expect(sql).not.toMatch(/\$\{.*\}/);
  });
});
