import { env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { applyAuthMigrations } from "../src/migrate";

beforeAll(async () => {
  await applyAuthMigrations();
}, 30_000);

describe("learn-mcp-step-14 OAuth boundary", () => {
  it("creates the Better Auth and organization schema in D1", async () => {
    const result = await env.AUTH_DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    ).all<{ name: string }>();
    const tables = new Set((result.results ?? []).map((row) => row.name));
    for (const table of ["user", "session", "account", "verification", "organization", "member", "oauthClient", "oauthAccessToken"]) {
      expect(tables.has(table), `expected D1 table ${table}`).toBe(true);
    }
  });

  it("rejects an unauthenticated MCP request with a protected-resource challenge", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-14.test/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2026-07-28",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2026-07-28",
          capabilities: {},
          clientInfo: { name: "step-04-auth-test", version: "1.0.0" },
        },
      }),
    });

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("resource_metadata");
  });

  it("publishes RFC 8414 authorization-server metadata at the path-insertion URL", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-14.test/.well-known/oauth-authorization-server/api/auth");
    expect(response.status).toBe(200);
    const metadata = await response.json() as {
      issuer?: string;
      authorization_endpoint?: string;
      token_endpoint?: string;
      jwks_uri?: string;
      client_id_metadata_document_supported?: boolean;
    };
    expect(metadata.issuer).toBe("https://learn-mcp-step-14.yolkova.workers.dev/api/auth");
    expect(metadata.authorization_endpoint).toContain("/api/auth/oauth2/authorize");
    expect(metadata.token_endpoint).toContain("/api/auth/oauth2/token");
    expect(metadata.jwks_uri).toContain("/api/auth/jwks");
    expect(metadata.client_id_metadata_document_supported).toBe(true);
  });

  it("publishes protected-resource discovery metadata", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-14.test/.well-known/oauth-protected-resource");
    expect(response.status).toBe(200);
    const metadata = await response.json() as { resource?: string; authorization_servers?: string[] };
    expect(metadata.resource).toBe("https://learn-mcp-step-14.yolkova.workers.dev/mcp");
    expect(metadata.authorization_servers?.length).toBeGreaterThan(0);
  });
});
