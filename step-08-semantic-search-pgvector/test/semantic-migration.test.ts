import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { vectorLiteral } from "../../src/semantic";

describe("semantic retrieval guardrails", () => {
  it("requires exactly 1,024 finite embedding dimensions", () => {
    expect(vectorLiteral(new Array(1024).fill(0.125)).slice(1,-1).split(",")).toHaveLength(1024);
    expect(() => vectorLiteral(new Array(1023).fill(0))).toThrow(/1,024/);
    const invalid = new Array(1024).fill(0); invalid[10] = Number.NaN;
    expect(() => vectorLiteral(invalid)).toThrow(/finite/);
  });

  it("keeps forced row-level security and both USING and WITH CHECK policies in the migration", async () => {
    const sql = await readFile(new URL("../../db/migrations/007_semantic_search.sql", import.meta.url), "utf8");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("USING (org_id = current_setting('app.tenant_id', true))");
    expect(sql).toContain("WITH CHECK (org_id = current_setting('app.tenant_id', true))");
    expect(sql).toContain("vector(1024)");
  });
});
