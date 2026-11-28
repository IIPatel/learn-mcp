const endpoint = process.env.MCP_URL ?? "https://learn-mcp-step-03.ipatel-me.workers.dev/mcp";
const protocolVersion = "2026-07-28";
let requestId = 0;

async function rpc(method, params = {}, allowToolError = false) {
  const id = ++requestId;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": protocolVersion,
      "Mcp-Method": method,
      ...(method === "tools/call" && typeof params.name === "string" ? { "Mcp-Name": params.name } : {}),
      ...(method === "prompts/get" && typeof params.name === "string" ? { "Mcp-Name": params.name } : {}),
      ...(method === "resources/read" && typeof params.uri === "string" ? { "Mcp-Name": params.uri } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0", id, method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": protocolVersion,
          "io.modelcontextprotocol/clientInfo": { name: "learn-mcp-step-03-live-smoke", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`${method} returned HTTP ${response.status}: ${body}`);
  const payload = JSON.parse(body);
  if (payload.error) throw new Error(`${method} returned JSON-RPC error: ${payload.error.message}`);
  if (payload.result?.isError && !allowToolError) throw new Error(`${method} returned tool error: ${payload.result.content?.[0]?.text ?? "unknown"}`);
  return payload.result;
}

const tools = await rpc("tools/list");
const expectedTools = ["create_note", "delete_note", "get_note", "list_notes"];
if (JSON.stringify((tools.tools ?? []).map((tool) => tool.name).sort()) !== JSON.stringify(expectedTools)) {
  throw new Error("Unexpected Step 03 tool catalog");
}
console.log("PASS tools/list");

const promptList = await rpc("prompts/list");
if (!(promptList.prompts ?? []).some((prompt) => prompt.name === "summarize_notes")) throw new Error("summarize_notes prompt missing");
const prompt = await rpc("prompts/get", { name: "summarize_notes", arguments: { tag: "weekly" } });
if (!prompt.messages?.[0]?.content?.text?.includes('Only include notes whose exact tag equals this JSON-encoded literal: "weekly".')) throw new Error("Prompt tag argument was not applied");
console.log("PASS prompts/list + prompts/get");

const title = `Step 03 resource smoke ${crypto.randomUUID()}`;
const created = await rpc("tools/call", { name: "create_note", arguments: { title, body: "Disposable resource fixture.", tags: ["weekly"] } });
const note = created.structuredContent?.note;
if (!note?.id) throw new Error("create_note did not return an ID");
try {
  // Workers KV is eventually consistent: a newly written key may take up to
  // 60 seconds to appear in list() from another edge location. Poll the actual
  // MCP resource operation rather than treating a transient empty list as a
  // server registration failure.
  const expectedUri = `note://${note.id}`;
  let listed;
  let visible = false;
  const visibilityDeadline = Date.now() + 70_000;
  do {
    listed = await rpc("resources/list");
    visible = (listed.resources ?? []).some((resource) => resource.uri === expectedUri);
    if (!visible) await new Promise((resolve) => setTimeout(resolve, 5_000));
  } while (!visible && Date.now() < visibilityDeadline);
  if (!visible) throw new Error(`Created note ${expectedUri} did not become visible in resources/list within 70 seconds`);
  const templates = await rpc("resources/templates/list");
  if (!(templates.resourceTemplates ?? []).some((template) => template.uriTemplate === "note://{id}")) throw new Error("note://{id} template missing");
  const read = await rpc("resources/read", { uri: `note://${note.id}` });
  if (!read.contents?.[0]?.text?.includes("Disposable resource fixture.")) throw new Error("resources/read did not return note text");
  const filtered = await rpc("tools/call", { name: "list_notes", arguments: { limit: 100, tag: "weekly" } });
  if (!(filtered.structuredContent?.notes ?? []).some((item) => item.id === note.id)) throw new Error("Tag filter omitted test note");
  console.log("PASS resources/list + resources/templates/list + resources/read + tag filter");
} finally {
  const deleted = await rpc("tools/call", { name: "delete_note", arguments: { id: note.id } });
  if (deleted.structuredContent?.deleted !== true) throw new Error("Test note cleanup failed");
  const after = await rpc("tools/call", { name: "get_note", arguments: { id: note.id } }, true);
  if (after.isError !== true) throw new Error("Test note still exists after cleanup");
}
console.log("PASS cleanup verified");
