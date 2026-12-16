import { describe, expect, it } from "vitest";
import { vectorLiteral } from "../src/semantic";

describe("pgvector embedding boundary", () => {
  it("accepts exactly 1,024 finite dimensions", () => {
    const vector = vectorLiteral(new Array(1024).fill(0.125));
    expect(vector.startsWith("[")).toBe(true);
    expect(vector.endsWith("]")).toBe(true);
    expect(vector.slice(1,-1).split(",")).toHaveLength(1024);
  });

  it("rejects a vector with the wrong dimension count", () => {
    expect(() => vectorLiteral(new Array(1023).fill(0))).toThrow(/1,024/);
  });

  it("rejects non-finite vector values", () => {
    const vector = new Array(1024).fill(0);
    vector[17] = Number.NaN;
    expect(() => vectorLiteral(vector)).toThrow(/finite/);
  });
});

describe("semantic write-tool rate limiting", () => {
  it("rate limits policy document writes before embedding or database work", async () => {
    const handlers = new Map<string, (input: any) => Promise<any>>();
    const server = { registerTool: (name: string, _config: unknown, handler: (input: any) => Promise<any>) => handlers.set(name, handler) };
    let calls = 0;
    const { registerSemanticTools } = await import("../src/semantic");
    registerSemanticTools(
      server as never,
      { orgId: "company-a", role: "admin" } as never,
      "postgres://user:pass@example.test/db",
      { run: async () => ({ data: [] }) },
      async () => { calls++; throw new Error("RATE_LIMITED: wait before retrying"); },
    );
    const handler = handlers.get("add_policy_document");
    expect(handler).toBeDefined();
    await expect(handler!({ documentId: "safety", documentName: "Safety Policy", content: "A sufficiently long policy statement." }))
      .rejects.toThrow(/RATE_LIMITED/);
    expect(calls).toBe(1);
  });
});

describe("tenant-scoped product lookup", () => {
  it("returns product IDs and catalog prices from the signed-in company's catalog", async () => {
    const { PRODUCT_LEXICAL_LOOKUP_SQL, PRODUCT_SEMANTIC_LOOKUP_SQL } = await import("../src/semantic");
    for (const sql of [PRODUCT_LEXICAL_LOOKUP_SQL, PRODUCT_SEMANTIC_LOOKUP_SQL]) {
      expect(sql).toContain("product_id");
      expect(sql).toContain("catalog_price::text AS catalog_price");
      expect(sql).toContain("org_id=$");
    }
  });
});
