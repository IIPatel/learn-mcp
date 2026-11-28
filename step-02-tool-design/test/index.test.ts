import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface RpcResponse {
  result?: {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
  };
  error?: { code?: number; message: string };
}

async function rpc(method: string, params: Record<string, unknown> = {}, id = 1): Promise<RpcResponse> {
  const response = await SELF.fetch("https://learn-mcp-step-02.test/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": method,
      ...(method === "tools/call" && typeof params.name === "string" ? { "Mcp-Name": params.name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "learn-mcp-step-02-tests", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });

  const responseText = await response.text();
  expect(response.status, responseText).toBe(200);
  return JSON.parse(responseText) as RpcResponse;
}

function callTool(name: string, args: Record<string, unknown>, id = 1) {
  return rpc("tools/call", { name, arguments: args }, id);
}

describe("learn-mcp-step-02 tool design", () => {
  it("publishes four specific tools with safety annotations", async () => {
    const response = await rpc("tools/list");
    const tools = (response.result?.structuredContent?.tools ?? []) as Array<{
      name: string;
      description?: string;
      annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
    }>;

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_note",
      "delete_note",
      "get_note",
      "list_notes",
    ]);
    expect(tools.every((tool) => Boolean(tool.description?.trim()))).toBe(true);
    expect(tools.find((tool) => tool.name === "list_notes")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((tool) => tool.name === "get_note")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((tool) => tool.name === "delete_note")?.annotations?.destructiveHint).toBe(true);
  });

  it("creates, lists and retrieves a note across separate MCP requests", async () => {
    const title = `Vitest persistence check ${crypto.randomUUID()}`;
    const body = "A note written in one request and retrieved in later requests.";

    const created = await callTool("create_note", { title, body }, 2);
    expect(created.error).toBeUndefined();
    expect(created.result?.isError).not.toBe(true);
    const note = created.result?.structuredContent?.note as {
      id: string;
      title: string;
      body: string;
      createdAt: string;
      updatedAt: string;
    };
    expect(note.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(note.title).toBe(title);
    expect(note.body).toBe(body);
    expect(new Date(note.createdAt).toISOString()).toBe(note.createdAt);

    const listed = await callTool("list_notes", { limit: 100 }, 3);
    const notes = listed.result?.structuredContent?.notes as Array<{ id: string; title: string }>;
    expect(notes.some((item) => item.id === note.id && item.title === title)).toBe(true);

    const retrieved = await callTool("get_note", { id: note.id }, 4);
    const saved = retrieved.result?.structuredContent?.note as { id: string; title: string; body: string };
    expect(saved).toEqual(expect.objectContaining({ id: note.id, title, body }));
  });

  it("returns a recoverable error for a valid but missing note ID", async () => {
    const missingId = "00000000-0000-4000-8000-000000000000";
    const response = await callTool("get_note", { id: missingId }, 5);
    expect(response.error).toBeUndefined();
    expect(response.result?.isError).toBe(true);
    expect(response.result?.content?.[0]?.text).toContain(`No note exists with ID ${missingId}`);
  });

  it("rejects malformed UUIDs and empty titles at the schema boundary", async () => {
    const badId = await callTool("get_note", { id: "not-a-uuid" }, 6);
    expect(Boolean(badId.error) || badId.result?.isError === true).toBe(true);

    const emptyTitle = await callTool("create_note", { title: "   ", body: "A valid body" }, 7);
    expect(Boolean(emptyTitle.error) || emptyTitle.result?.isError === true).toBe(true);
  });
});
