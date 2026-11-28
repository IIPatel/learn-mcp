const endpoint = process.env.MCP_URL ?? "https://learn-mcp-step-02.ipatel-me.workers.dev/mcp";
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
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": protocolVersion,
          "io.modelcontextprotocol/clientInfo": { name: "learn-mcp-step-02-live-smoke", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });

  const text = await response.text();
  if (!response.ok) throw new Error(`${method} returned HTTP ${response.status}: ${text}`);
  const payload = JSON.parse(text);
  if (payload.error) throw new Error(`${method} returned JSON-RPC error: ${payload.error.message}`);
  if (payload.result?.isError && !allowToolError) throw new Error(`${method} returned tool error: ${payload.result.content?.[0]?.text ?? "unknown"}`);
  return payload.result;
}

const approvedDeletionId = "8e40d214-e17e-4daa-b60d-dfde83e7ef60";
const beforeDeletion = await rpc("tools/call", {
  name: "get_note",
  arguments: { id: approvedDeletionId },
}, true);
if (beforeDeletion.isError !== true) {
  const deletion = await rpc("tools/call", {
    name: "delete_note",
    arguments: { id: approvedDeletionId },
  });
  if (deletion.structuredContent?.deleted !== true || deletion.structuredContent?.id !== approvedDeletionId) {
    throw new Error("delete_note did not confirm deletion of the approved disposable note");
  }
  console.log(`PASS delete_note: ${approvedDeletionId}`);
} else if (!beforeDeletion.content?.[0]?.text?.includes(`No note exists with ID ${approvedDeletionId}`)) {
  throw new Error("Initial get_note returned an unexpected error");
} else {
  console.log("PASS delete_note: approved note was already absent after the previous successful delete call");
}

const afterDeletion = await rpc("tools/call", {
  name: "get_note",
  arguments: { id: approvedDeletionId },
}, true);
if (afterDeletion.isError !== true || !afterDeletion.content?.[0]?.text?.includes(`No note exists with ID ${approvedDeletionId}`)) {
  throw new Error("get_note did not confirm the approved note is deleted");
}
console.log("PASS get_note after deletion: recoverable not-found result confirmed");

const listed = await rpc("tools/list");
const tools = listed.tools ?? [];
const names = tools.map((tool) => tool.name).sort();
const expected = ["create_note", "delete_note", "get_note", "list_notes"];
if (JSON.stringify(names) !== JSON.stringify(expected)) {
  throw new Error(`Unexpected remote tools: ${JSON.stringify(names)}`);
}
if (!tools.find((tool) => tool.name === "delete_note")?.annotations?.destructiveHint) {
  throw new Error("delete_note is missing destructiveHint");
}
if (!tools.find((tool) => tool.name === "list_notes")?.annotations?.readOnlyHint) {
  throw new Error("list_notes is missing readOnlyHint");
}
console.log("PASS tools/list: four named tools and safety annotations verified");

const title = `Step 02 live smoke ${new Date().toISOString()} ${crypto.randomUUID()}`;
const body = "Disposable verification record created by the Step 02 GitHub Actions live smoke test.";
const created = await rpc("tools/call", {
  name: "create_note",
  arguments: { title, body },
});
const note = created.structuredContent?.note;
if (!note?.id || note.title !== title || note.body !== body) {
  throw new Error("create_note did not return the expected structured note");
}
console.log(`PASS create_note: ${note.id}`);

const listedNotes = await rpc("tools/call", {
  name: "list_notes",
  arguments: { limit: 100 },
});
const found = (listedNotes.structuredContent?.notes ?? []).some((item) => item.id === note.id);
if (!found) throw new Error("New note was not found by list_notes");
console.log("PASS list_notes: newly created note is visible");

const retrieved = await rpc("tools/call", {
  name: "get_note",
  arguments: { id: note.id },
});
const saved = retrieved.structuredContent?.note;
if (saved?.id !== note.id || saved?.title !== title || saved?.body !== body) {
  throw new Error("get_note did not return the persisted note");
}
console.log("PASS get_note: persisted title and body match");
console.log(`TEST_NOTE_ID=${note.id}`);

const cleaned = await rpc("tools/call", {
  name: "delete_note",
  arguments: { id: note.id },
});
if (cleaned.structuredContent?.deleted !== true || cleaned.structuredContent?.id !== note.id) {
  throw new Error("Cleanup delete_note did not confirm deletion of the test fixture");
}
const cleanupCheck = await rpc("tools/call", {
  name: "get_note",
  arguments: { id: note.id },
}, true);
if (cleanupCheck.isError !== true || !cleanupCheck.content?.[0]?.text?.includes(`No note exists with ID ${note.id}`)) {
  throw new Error("Test fixture cleanup could not be verified through get_note");
}
console.log("PASS delete_note + get_note: generated test fixture deleted and absence verified");
