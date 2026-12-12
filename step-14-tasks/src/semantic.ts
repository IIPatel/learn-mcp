import postgres from "postgres";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "./tenant";

export interface AiBinding {
  run(model: string, input: { text: string | string[] }): Promise<{ data?: number[][] }>;
}

const MODEL = "@cf/baai/bge-m3";
const DIMENSIONS = 1024;
const DEFAULT_THRESHOLD = 0.55;

export const PRODUCT_LEXICAL_LOOKUP_SQL = "SELECT product_id, product_name, description, catalog_price::text AS catalog_price, 1.0::float8 AS similarity FROM products WHERE org_id=$1 AND (product_id ILIKE '%' || $2 || '%' OR product_name ILIKE '%' || $2 || '%' OR description ILIKE '%' || $2 || '%') ORDER BY CASE WHEN product_id ILIKE $2 THEN 0 WHEN product_name ILIKE $2 THEN 1 ELSE 2 END LIMIT $3";
export const PRODUCT_SEMANTIC_LOOKUP_SQL = "SELECT product_id, product_name, description, catalog_price::text AS catalog_price, (1 - (description_embedding <=> $1::vector))::float8 AS similarity FROM products WHERE org_id=$2 AND description_embedding IS NOT NULL ORDER BY description_embedding <=> $1::vector LIMIT $3";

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
  const db = postgres(connectionString, { max: 4, prepare: false, idle_timeout: 20, connect_timeout: 10 });

  async function embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const result = await ai.run(MODEL, { text: texts });
    if (!Array.isArray(result.data) || result.data.length !== texts.length) {
      throw new Error("Workers AI returned an unexpected embedding response.");
    }
    return result.data.map(vectorLiteral).map((value) => value.slice(1, -1).split(",").map(Number));
  }

  async function withTenant<T>(work: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return db.begin(async (tx) => {
      await tx.unsafe("SELECT set_config('app.tenant_id', $1, true)", [tenant.orgId]);
      return work(tx);
    }) as unknown as Promise<T>;
  }

  server.registerTool("search_sales_policy", {
    description: "Search the signed-in company's policy documents by meaning. Returns up to three passages with document name, line and similarity. Cite these sources. If abstained is true, say the company's policies do not cover the question; do not guess.",
    inputSchema: {
      query: z.string().min(3).max(2000),
      threshold: z.number().min(0).max(1).optional(),
    },
    annotations: { readOnlyHint: true },
  }, async ({ query, threshold }) => {
    const [embedding] = await embed([query]);
    const vector = vectorLiteral(embedding);
    const cutoff = threshold ?? DEFAULT_THRESHOLD;
    const matches = await withTenant((tx) => tx.unsafe(
      "SELECT p.document_id, d.document_name, p.line, p.content, (1 - (p.embedding <=> $1::vector))::float8 AS similarity FROM policy_passages p JOIN policy_documents d USING (org_id, document_id) WHERE p.org_id = $2 ORDER BY p.embedding <=> $1::vector LIMIT 3",
      [vector, tenant.orgId],
    )) as unknown as Array<{ document_id: string; document_name: string; line: number; content: string; similarity: number }>;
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
    const searches = await withTenant(async (tx) => {
      const lexical = await tx.unsafe(
        PRODUCT_LEXICAL_LOOKUP_SQL,
        [tenant.orgId, query.trim(), maxResults],
      );
      const semantic = queryEmbedding ? await tx.unsafe(
        PRODUCT_SEMANTIC_LOOKUP_SQL,
        [vectorLiteral(queryEmbedding), tenant.orgId, maxResults],
      ) : [];
      return { lexical, semantic };
    }) as unknown as {
      lexical: Array<{ product_id: string; product_name: string; description: string; catalog_price: string; similarity: number }>;
      semantic: Array<{ product_id: string; product_name: string; description: string; catalog_price: string; similarity: number }>;
    };
    const exact = searches.lexical.map((row) => ({ ...row, similarity: Number(row.similarity), matchType: "lexical" as const }));
    const seen = new Set(exact.map((row) => row.product_id));
    const semantic = searches.semantic
      .filter((row) => !seen.has(row.product_id))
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
    await withTenant(async (tx) => {
      await tx.unsafe("INSERT INTO policy_documents (org_id, document_id, document_name, version) VALUES ($1,$2,$3,1) ON CONFLICT (org_id,document_id) DO UPDATE SET document_name=EXCLUDED.document_name, version=policy_documents.version+1, created_at=now()", [tenant.orgId, documentId, documentName]);
      await tx.unsafe("DELETE FROM policy_passages WHERE org_id=$1 AND document_id=$2", [tenant.orgId, documentId]);
      for (let i = 0; i < passages.length; i++) {
        await tx.unsafe("INSERT INTO policy_passages (org_id,document_id,line,content,embedding) VALUES ($1,$2,$3,$4,$5::vector)", [tenant.orgId, documentId, passages[i].line, passages[i].content, vectorLiteral(vectors[i])]);
      }
    });
    const payload = { stored: true, documentId, documentName, passageCount: passages.length, dimensions: DIMENSIONS };
    return { structuredContent: payload, content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
  });
}
