import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("Step 15 remote OAuth resource boundary", () => {
  it("rejects an unauthenticated MCP request with a Step 15 protected-resource challenge", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-15.test/mcp", {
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
          clientInfo: { name: "step-15-auth-test", version: "1.0.0" },
        },
      }),
    });

    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain("resource_metadata");
    expect(challenge).toContain("learn-mcp-step-15.yolkova.workers.dev");
  });

  it("publishes protected-resource metadata pointing to Step 14 as the authorization server", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-15.test/.well-known/oauth-protected-resource");
    expect(response.status).toBe(200);
    const metadata = await response.json() as {
      resource?: string;
      authorization_servers?: string[];
      scopes_supported?: string[];
      bearer_methods_supported?: string[];
    };
    expect(metadata.resource).toBe("https://learn-mcp-step-15.yolkova.workers.dev/mcp");
    expect(metadata.authorization_servers).toEqual([
      "https://learn-mcp-step-14.yolkova.workers.dev/api/auth",
    ]);
    expect(metadata.scopes_supported).toEqual(["mcp:tools"]);
    expect(metadata.bearer_methods_supported).toEqual(["header"]);
  });

  it("publishes the path-aware protected-resource metadata URL", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-15.test/.well-known/oauth-protected-resource/mcp");
    expect(response.status).toBe(200);
    const metadata = await response.json() as { resource?: string; authorization_servers?: string[] };
    expect(metadata.resource).toBe("https://learn-mcp-step-15.yolkova.workers.dev/mcp");
    expect(metadata.authorization_servers).toEqual([
      "https://learn-mcp-step-14.yolkova.workers.dev/api/auth",
    ]);
  });
});
