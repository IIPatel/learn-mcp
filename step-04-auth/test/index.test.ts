import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("learn-mcp-step-04 OAuth boundary", () => {
  it("rejects an unauthenticated MCP request with a protected-resource challenge", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-04.test/mcp", {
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

  it("publishes protected-resource discovery metadata", async () => {
    const response = await SELF.fetch("https://learn-mcp-step-04.test/.well-known/oauth-protected-resource");
    expect(response.status).toBe(200);
    const metadata = await response.json() as { resource?: string; authorization_servers?: string[] };
    expect(metadata.resource).toBe("https://learn-mcp-step-04.ipatel-me.workers.dev/mcp");
    expect(metadata.authorization_servers?.length).toBeGreaterThan(0);
  });
});
