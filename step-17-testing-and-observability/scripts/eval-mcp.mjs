import { readFile } from "node:fs/promises";

const base = process.env.MCP_URL ?? "https://learn-mcp-step-17.yolkova.workers.dev/mcp";
const token = process.env.MCP_ACCESS_TOKEN;
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!token) throw new Error("MCP_ACCESS_TOKEN is required for the staging MCP server.");
if (!apiKey) throw new Error("ANTHROPIC_API_KEY is required for automated Claude API evals.");
const { cases } = JSON.parse(await readFile(new URL("../evals/prompts.json", import.meta.url), "utf8"));
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2026-07-28" };
let rpcId = 1;
async function rpc(method, params = {}) {
  const response = await fetch(base, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }) });
  const body = await response.text();
  if (!response.ok) throw new Error(`MCP ${method} returned ${response.status}: ${body.slice(0,500)}`);
  if ((response.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const data = body.split("\n").filter(x => x.startsWith("data:")).map(x => x.slice(5).trim()).filter(Boolean);
    if (!data.length) throw new Error(`MCP ${method} returned an empty event stream`);
    const result = JSON.parse(data.at(-1));
    if (result.error) throw new Error(JSON.stringify(result.error));
    return result.result;
  }
  const result = JSON.parse(body);
  if (result.error) throw new Error(JSON.stringify(result.error));
  return result.result;
}
const listed = await rpc("tools/list");
const definitions = (listed.tools ?? []).map(t => ({ name: t.name, description: t.description ?? "", input_schema: t.inputSchema ?? { type:"object", properties:{} } }));
const byName = new Map(definitions.map(t => [t.name,t]));
const results = [];
for (const item of cases) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.CLAUDE_EVAL_MODEL ?? "claude-sonnet-4-5", max_tokens: 512, messages: [{ role:"user", content:item.prompt }], tools:definitions, tool_choice:{type:"auto"} })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`Claude API ${response.status}: ${JSON.stringify(payload).slice(0,700)}`);
  const chosen = (payload.content ?? []).find(x => x.type === "tool_use");
  const choicePass = chosen?.name === item.expectedTool;
  let run = "skipped-write-or-choice-failed";
  if (choicePass && item.executionPolicy === "read-only") {
    if (!byName.has(chosen.name)) throw new Error(`Chosen tool missing from live tools/list: ${chosen.name}`);
    const called = await rpc("tools/call", { name: chosen.name, arguments: chosen.input ?? {} });
    run = called?.isError ? "failed" : "passed";
  }
  results.push({ id:item.id, expected:item.expectedTool, actual:chosen?.name ?? null, arguments:chosen?.input ?? null, choice:choicePass?"pass":"fail", readOnlyRun:run });
}
const passed = results.filter(x=>x.choice==="pass").length;
const executed = results.filter(x=>x.readOnlyRun==="passed").length;
console.log(JSON.stringify({ evaluatedAt:new Date().toISOString(), total:results.length, choicePassed:passed, readOnlyExecuted:executed, results },null,2));
if (passed !== results.length) process.exitCode = 1;
