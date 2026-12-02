import { McpServer, ResourceTemplate, createMcpHandler } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { auth } from "./auth";
import { applyAuthMigrations } from "./migrate";
import { resolveTenantIdentity } from "./identity";
import { renderConsent, renderOrganizationPicker, renderSignIn, renderSignUp } from "./pages";
import { fetchClientMetadataResource } from "./cimd-transport";
import { BUSINESS_QUESTIONS, createSalesRepository, type BusinessQuestion } from "./sales";
import type { Identity } from "./types";

const baseURL = env.BETTER_AUTH_URL;
const resource = `${baseURL}/mcp`;
const organizationClaim = `${baseURL}/claims/organization_id`;

async function constantTimeEqual(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [leftDigest, rightDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const a = new Uint8Array(leftDigest);
  const b = new Uint8Array(rightDigest);
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

function createServer(identity: Identity): McpServer {
  const sales = createSalesRepository(env.DATABASE_URL, identity);
  const server = new McpServer({ name: "learn-mcp-step-05", version: "1.0.0" });
  const question = z.enum(BUSINESS_QUESTIONS);
  server.registerTool("describe_schema", {
    description: "Describe the five normalized sales tables, columns and keys. Use this to explain the schema. No arbitrary SQL is accepted.",
    inputSchema: {}, annotations: { readOnlyHint: true },
  }, async () => {
    const rows = await sales.describe() as Array<{table_name:string;column_name:string;data_type:string;is_nullable:string}>;
    const schema = Object.groupBy(rows, row => row.table_name);
    return { structuredContent: { schema, tenantKey: "org_id participates in every primary and foreign key" },
      content: [{ type: "text" as const, text: Object.entries(schema).map(([name,cols]) => name + ": " + cols?.map(x => x.column_name + " (" + x.data_type + ")").join(", ")).join("\n") + "\nComposite tenant keys prevent cross-company references." }] };
  });
  server.registerTool("answer_business_question", {
    description: "Answer one of ten named sales questions using fixed parameterized SQL scoped to the signed-in company. Never accept or generate SQL.",
    inputSchema: { question, since: z.string().date().nullable().optional() }, annotations: { readOnlyHint: true },
  }, async ({question, since}) => {
    const rows = await sales.answer(question as BusinessQuestion, since ?? null);
    return { structuredContent: { question, since: since ?? null, rows }, content: [{ type: "text" as const, text: JSON.stringify(rows) }] };
  });
  server.registerTool("compare_designs", {
    description: "Compare the normalized answer with the flat spreadsheet and report customer-city update anomalies for the signed-in company. Fixed SQL only.",
    inputSchema: { question, since: z.string().date().nullable().optional() }, annotations: { readOnlyHint: true },
  }, async ({question, since}) => {
    const result = await sales.compare(question as BusinessQuestion, since ?? null);
    return { structuredContent: { question, since: since ?? null, ...result }, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
  });
  return server;
}

const protectedMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    const identity = await resolveTenantIdentity(env.AUTH_DB, claims as Record<string, unknown>, organizationClaim);
    if (!identity) {
      return new Response(JSON.stringify({ error: "forbidden", message: "No active membership in the selected company." }), {
        status: 403, headers: { "content-type": "application/json" },
      });
    }

    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const scope = typeof claims.scope === "string" ? claims.scope.split(/\s+/).filter(Boolean) : [];
    const authInfo = {
      token,
      clientId: typeof claims.client_id === "string" ? claims.client_id : "unknown",
      scopes: scope,
      expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
      resource: new URL(resource),
      extra: claims,
    };
    const handler = createMcpHandler(() => createServer(identity), { legacy: "reject" });
    return handler.fetch(request, { authInfo });
  },
  { resource, requiredScopes: ["mcp:tools"] },
);

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__internal/cimd-diagnostic") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const migrationEnv = env as typeof env & { MIGRATION_SECRET?: string };
      const expected = migrationEnv.MIGRATION_SECRET;
      const authorization = request.headers.get("authorization") ?? "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!expected || !supplied || !(await constantTimeEqual(supplied, expected))) {
        return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store", "www-authenticate": "Bearer" } });
      }
      const targets = [
        { client: "Claude", url: "https://claude.ai/oauth/mcp-oauth-client-metadata" },
        { client: "ChatGPT", url: "https://chatgpt.com/oauth/client.json" },
      ];
      const results = await Promise.all(targets.map(async ({ client, url }) => {
        const started = Date.now();
        let pinned: Record<string, unknown>;
        try {
          const response = await fetchClientMetadataResource(new Request(url, {
            method: "GET", headers: { accept: "application/json" },
            redirect: "manual", signal: AbortSignal.timeout(12000),
          }));
          const body = await response.text();
          let jsonValid = false;
          let metadataFields: string[] = [];
          try { const parsed = JSON.parse(body); jsonValid = !!parsed && typeof parsed === "object" && !Array.isArray(parsed); metadataFields = jsonValid ? Object.keys(parsed).slice(0, 30) : []; } catch {}
          pinned = { status: response.status, contentType: response.headers.get("content-type"), server: response.headers.get("server"), cfMitigated: response.headers.get("cf-mitigated"), locationHost: response.headers.get("location") ? (() => { try { return new URL(response.headers.get("location")!, url).host; } catch { return "invalid"; } })() : null, bodyPreview: body.slice(0, 500), jsonValid, metadataFields };
        } catch (error) { pinned = { error: error instanceof Error ? error.message : String(error) }; }

        let nativeFetch: Record<string, unknown>;
        try {
          const response = await fetch(url, {
            method: "GET", headers: { accept: "application/json", "user-agent": "Learn-MCP-CIMD-Diagnostic/1.0" },
            redirect: "manual", signal: AbortSignal.timeout(12000),
          });
          const body = await response.text();
          let jsonValid = false;
          let metadataFields: string[] = [];
          try { const parsed = JSON.parse(body); jsonValid = !!parsed && typeof parsed === "object" && !Array.isArray(parsed); metadataFields = jsonValid ? Object.keys(parsed).slice(0, 30) : []; } catch {}
          nativeFetch = { status: response.status, contentType: response.headers.get("content-type"), server: response.headers.get("server"), cfMitigated: response.headers.get("cf-mitigated"), locationHost: response.headers.get("location") ? (() => { try { return new URL(response.headers.get("location")!, url).host; } catch { return "invalid"; } })() : null, bodyPreview: body.slice(0, 500), jsonValid, metadataFields };
        } catch (error) { nativeFetch = { error: error instanceof Error ? error.message : String(error) }; }
        return { client, host: new URL(url).host, pinnedTransport: pinned, nativeFetch, elapsedMs: Date.now() - started };
      }));
      return Response.json({ ok: true, testedAt: new Date().toISOString(), results }, {
        headers: { "cache-control": "no-store" },
      });
    }
    if (url.pathname === "/__internal/migrate") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const migrationEnv = env as typeof env & { MIGRATION_SECRET?: string };
      const expected = migrationEnv.MIGRATION_SECRET;
      const authorization = request.headers.get("authorization") ?? "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!expected || !supplied || !(await constantTimeEqual(supplied, expected))) {
        return new Response("Unauthorized", {
          status: 401,
          headers: { "cache-control": "no-store", "www-authenticate": "Bearer" },
        });
      }
      const result = await applyAuthMigrations();
      return Response.json({ ok: true, ...result }, { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/mcp") return protectedMcp(request);
    if (url.pathname === "/sign-in") return renderSignIn(request);
    if (url.pathname === "/sign-up") return renderSignUp(request);
    if (url.pathname === "/consent") return renderConsent(request);
    if (url.pathname === "/select-organization") return renderOrganizationPicker(request);
    if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/.well-known/")) {
      return auth.handler(request);
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler;
