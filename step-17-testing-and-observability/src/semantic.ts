import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "./tenant";
import { createSemanticRepository, PRODUCT_LEXICAL_LOOKUP_SQL, PRODUCT_SEMANTIC_LOOKUP_SQL } from "./semantic-repository";
export { PRODUCT_LEXICAL_LOOKUP_SQL, PRODUCT_SEMANTIC_LOOKUP_SQL } from "./semantic-repository";

export interface AiBinding {
  run(model: string, input: { text: string | string[] }): Promise<{ data?: number[][] }>;
}

const MODEL = "@cf/baai/bge-m3";
const DIMENSIONS = 1024;
const DEFAULT_THRESHOLD = 0.55;

export function vectorLiteral(values: number[]): string {
  if (values.length !== DIMENSIONS || values.some((n) => !Number.isFinite(n))) {
    throw new Error("Embedding model returned an invalid vector; expected 1,024 finite dimensions.");
  }
  return "[" + values.join(",") + "]";
}

export function registerSemanticTools(
  server: McpServer,
  tenant: TenantContext,
  connectionString: string,
  ai: AiBinding,
  enforceWriteLimit: () => Promise<void>,
): void {
  const repository=createSemanticRepository(connectionString,tenant);

  async function embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const result = await ai.run(MODEL, { text: texts });
    if (!Array.isArray(result.data) || result.data.length !== texts.length) {
      throw new Error("Workers AI returned an unexpected embedding response.");
    }
    return result.data.map(vectorLiteral).map((value) => value.slice(1, -1).split(",").map(Number));
  }

  server.registerTool("search_sales_policy", {
    description: "Search the signed-in company's policy documents by meaning. Returns up to three passages with document name, line and similarity. Cite these sources. If abstained is true, say the company's policies do not cover the question; do not guess.",
    inputSchema: { query: z.string().min(3).max(2000), threshold: z.number().min(0).max(1).optional() },
    annotations: { readOnlyHint: true },
  }, async ({ query, threshold }) => {
    const [embedding] = await embed([query]);
    const cutoff = threshold ?? DEFAULT_THRESHOLD;
    const matches = await repository.searchPolicy(vectorLiteral(embedding),3);
    const top = matches[0];
    if (!top || Number(top.similarity) < cutoff) {
      const result = { abstained: true, threshold: cutoff, message: "The company's policy documents do not cover this question closely enough. Say so and ask the user to contact their manager.", passages: [] };
      return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    }
    const result = { abstained: false, threshold: cutoff, passages: matches.map((row) => ({ ...row, similarity: Number(row.similarity) })) };
    return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
  });

  server.registerTool("find_products", {
    description: "Find products in the signed-in company's catalog by meaning or exact product code. Exact code/name matches are combined with semantic description matches; lexical matches rank first. Results include product ID, name, description, current catalog price, similarity and match type. Use the returned product ID internally when adding an item to a draft; never ask the user to supply an ID. Never search another company's catalog.",
    inputSchema: { query: z.string().min(2).max(1000), limit: z.number().int().min(1).max(10).optional() },
    annotations: { readOnlyHint: true },
  }, async ({ query, limit }) => {
    const maxResults = limit ?? 5;
    const looksLikeCode = /^[a-z0-9][a-z0-9_-]{3,}$/i.test(query.trim());
    const queryEmbedding = looksLikeCode ? null : (await embed([query]))[0];
    const searches = await repository.findProducts(query.trim(),queryEmbedding?vectorLiteral(queryEmbedding):null,maxResults);
    const exact = searches.lexical.map((row) => ({ ...row, similarity: Number(row.similarity), matchType: "lexical" as const }));
    const seen = new Set(exact.map((row) => row.product_id));
    const semantic = searches.semantic.filter((row) => !seen.has(row.product_id))
      .map((row) => ({ ...row, similarity: Number(row.similarity), matchType: "semantic" as const }));
    const payload = { products: [...exact, ...semantic].slice(0, maxResults) };
    return { structuredContent: payload, content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
  });

  server.registerTool("add_policy_document", {
    description: "Admin-only: add or replace one policy document for the signed-in company. Numbered lines become separately embedded, citable passages. Members cannot ingest policy documents.",
    inputSchema: {
      documentId: z.string().min(2).max(120).regex(/^[a-zA-Z0-9_-]+$/),
      documentName: z.string().min(3).max(200),
      content: z.string().min(20).max(20000),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  }, async ({ documentId, documentName, content }) => {
    await enforceWriteLimit();
    if (tenant.role !== "admin") throw new Error("Forbidden: company administrator role required.");
    const passages = content.split(/\r?\n/).map((line, index) => ({ line: index + 1, content: line.replace(/^\s*\d+[.)]\s*/, "").trim() })).filter((p) => p.content.length > 0);
    if (passages.length < 1 || passages.length > 50) throw new Error("A policy document must contain between 1 and 50 non-empty rules.");
    const vectors = await embed(passages.map((p) => p.content));
    await repository.upsertPolicyDocument(documentId,documentName,passages,vectors.map(vectorLiteral));
    const payload = { stored: true, documentId, documentName, passageCount: passages.length, dimensions: DIMENSIONS };
    return { structuredContent: payload, content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
  });
}
