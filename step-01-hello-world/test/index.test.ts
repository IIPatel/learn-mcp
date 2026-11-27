import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("learn-mcp-step-01", () => {
  it("answers 20 concurrent greet calls without mixing request data", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `Participant-${index + 1}`);

    const responses = await Promise.all(
      names.map(async (name, index) => {
        const response = await SELF.fetch("https://learn-mcp-step-01.test/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "MCP-Protocol-Version": "2026-07-28",
            "Mcp-Method": "tools/call",
            "Mcp-Name": "greet",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: index + 1,
            method: "tools/call",
            params: {
              name: "greet",
              arguments: { name },
              _meta: {
                "io.modelcontextprotocol/protocolVersion": "2026-07-28",
                "io.modelcontextprotocol/clientInfo": { name: "learn-mcp-test", version: "1.0.0" },
                "io.modelcontextprotocol/clientCapabilities": {},
              },
            },
          }),
        });

        const responseText = await response.text();
        expect(response.status, responseText).toBe(200);
        return JSON.parse(responseText) as {
          result?: { content?: Array<{ type: string; text?: string }> };
          error?: { message: string };
        };
      }),
    );

    for (const [index, name] of names.entries()) {
      const result = responses[index];
      expect(result.error).toBeUndefined();
      expect(result.result?.content?.[0]?.text).toContain(name);
    }
  });
});
