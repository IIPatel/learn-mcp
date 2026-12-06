import postgres from "postgres";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "./tenant";
import type { Identity } from "./types";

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
  identity: Identity,
  tenant: TenantContext,
  connectionString: string,
  ai: AiBinding,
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
      await tx.unsafe("SELECT set_config('app.tenant_id', $1, true)", [identity.organizationId]);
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
      [vector, identity.organizationId],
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
    description: "Find products in the signed-in company's catalog by meaning, using product descriptions. Results include product ID, name, description and similarity. Never search another company's catalog.",
    inputSchema: { query: z.string().min(2).max(1000), limit: z.number().int().min(1).max(10).optional() },
    annotations: { readOnlyHint: true },
  }, async ({ query, limit }) => {
    const [queryEmbedding] = await embed([query]);
    const queryVector = vectorLiteral(queryEmbedding);
    const result = await withTenant(async (tx) => {
      const pending = await tx.unsafe(
        "SELECT product_id, description FROM products WHERE org_id=$1 AND description_embedding IS NULL AND description <> '' LIMIT 100",
        [identity.organizationId],
      ) as Array<{ product_id: string; description: string }>;
      if (pending.length) {
        const vectors = await embed(pending.map((p) => p.description));
        for (let i = 0; i < pending.length; i++) {
          await tx.unsafe(
            "UPDATE products SET description_embedding=$1::vector WHERE org_id=$2 AND product_id=$3",
            [vectorLiteral(vectors[i]), identity.organizationId, pending[i].product_id],
          );
        }
      }
      return tx.unsafe(
        "SELECT product_id, product_name, description, (1 - (description_embedding <=> $1::vector))::float8 AS similarity FROM products WHERE org_id=$2 AND description_embedding IS NOT NULL ORDER BY description_embedding <=> $1::vector LIMIT $3",
        [queryVector, identity.organizationId, limit ?? 5],
      );
    }) as unknown as Array<{ product_id: string; product_name: string; description: string; similarity: number }>;
    const payload = { products: result.map((row) => ({ ...row, similarity: Number(row.similarity) })) };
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
    if (tenant.role !== "admin") throw new Error("Forbidden: company administrator role required.");
    const passages = content.split(/\r?\n/).map((line, index) => ({ line: index + 1, content: line.replace(/^\s*\d+[.)]\s*/, "").trim() })).filter((p) => p.content.length > 0);
    if (passages.length < 1 || passages.length > 50) throw new Error("A policy document must contain between 1 and 50 non-empty rules.");
    const vectors = await embed(passages.map((p) => p.content));
    await withTenant(async (tx) => {
      await tx.unsafe("INSERT INTO policy_documents (org_id, document_id, document_name, version) VALUES ($1,$2,$3,1) ON CONFLICT (org_id,document_id) DO UPDATE SET document_name=EXCLUDED.document_name, version=policy_documents.version+1, created_at=now()", [identity.organizationId, documentId, documentName]);
      await tx.unsafe("DELETE FROM policy_passages WHERE org_id=$1 AND document_id=$2", [identity.organizationId, documentId]);
      for (let i = 0; i < passages.length; i++) {
        await tx.unsafe("INSERT INTO policy_passages (org_id,document_id,line,content,embedding) VALUES ($1,$2,$3,$4,$5::vector)", [identity.organizationId, documentId, passages[i].line, passages[i].content, vectorLiteral(vectors[i])]);
      }
    });
    const payload = { stored: true, documentId, documentName, passageCount: passages.length, dimensions: DIMENSIONS };
    return { structuredContent: payload, content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
  });
}
