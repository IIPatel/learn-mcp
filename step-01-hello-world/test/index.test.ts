import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface ToolResponse {
  result?: {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  };
  error?: { message: string };
}

async function callTool(
  toolName: string,
  args: Record<string, unknown>,
  id = 1,
): Promise<ToolResponse> {
  const response = await SELF.fetch("https://learn-mcp-step-01.test/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
      "Mcp-Name": toolName,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: toolName,
        arguments: args,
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
  return JSON.parse(responseText) as ToolResponse;
}

describe("learn-mcp-step-01", () => {
  it("answers 20 concurrent greet calls without mixing request data", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `Participant-${index + 1}`);

    const responses = await Promise.all(
      names.map((name, index) => callTool("greet", { name }, index + 1)),
    );

    for (const [index, name] of names.entries()) {
      const result = responses[index];
      expect(result.error).toBeUndefined();
      expect(result.result?.content?.[0]?.text).toContain(name);
    }
  });

  it("returns the current time in the requested IANA timezone", async () => {
    const response = await callTool("get_time", { timezone: "Asia/Karachi" });

    expect(response.error).toBeUndefined();
    expect(response.result?.isError).not.toBe(true);
    expect(response.result?.content?.[0]?.text).toContain("Current time in Asia/Karachi:");
    expect(response.result?.content?.[0]?.text).toMatch(/ISO 8601: \d{4}-\d{2}-\d{2}T/);
  });

  it("returns a useful tool error for an invalid timezone", async () => {
    const response = await callTool("get_time", { timezone: "Not/A_Timezone" });

    expect(response.error).toBeUndefined();
    expect(response.result?.isError).toBe(true);
    expect(response.result?.content?.[0]?.text).toContain("Invalid IANA timezone");
  });
});
