import { readFile } from "node:fs/promises";

const base = process.env.MCP_URL ?? "https://learn-mcp-step-17.yolkova.workers.dev/mcp";
const token = process.env.MCP_ACCESS_TOKEN;
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!token) throw new Error("MCP_ACCESS_TOKEN is required for the staging MCP server.");
if (!apiKey) throw new Error("ANTHROPIC_API_KEY is required for automated Claude API evals.");
const { cases } = JSON.parse(await readFile(new URL("../evals/prompts.json", import.meta.url), "utf8"));
const headers = { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2026-07-28" };
let rpcId = 1;
function utcDateTokens(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const iso = date => date.toISOString().slice(0, 10);
  return {
    "$TODAY_UTC": iso(now),
    "$CURRENT_MONTH_START_UTC": iso(new Date(Date.UTC(year, month, 1))),
    "$CURRENT_QUARTER_START_UTC": iso(new Date(Date.UTC(year, Math.floor(month / 3) * 3, 1))),
    "$CURRENT_YEAR_START_UTC": year + "-01-01",
    "$PREVIOUS_YEAR_START_UTC": (year - 1) + "-01-01",
    "$PREVIOUS_YEAR_END_UTC": (year - 1) + "-12-31",
    "$PREVIOUS_MONTH_START_UTC": iso(new Date(Date.UTC(year, month - 1, 1))),
    "$PREVIOUS_MONTH_END_UTC": iso(new Date(Date.UTC(year, month, 0)))
  };
}
function resolveExpected(value, tokens) {
  if (typeof value === "string" && Object.hasOwn(tokens, value)) return tokens[value];
  if (Array.isArray(value)) return value.map(item => resolveExpected(item, tokens));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key,item]) => [key,resolveExpected(item,tokens)]));
  return value;
}
const dateTokens = utcDateTokens();
function matchesExpected(actual, expected) {
  if (expected === "<resolved-id>") return typeof actual === "string" && actual.length > 0;
  if (expected && typeof expected === "object" && !Array.isArray(expected)) return Object.entries(expected).every(([key,value]) => matchesExpected(actual?.[key], value));
  if (Array.isArray(expected)) return Array.isArray(actual) && expected.every((value,index) => matchesExpected(actual[index],value));
  return actual === expected;
}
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
const readOnlyNames = new Set(["describe_schema","answer_business_question","get_sales_summary","list_orders","find_customers","get_company_settings","get_company_playbook","list_my_companies","get_report_status","show_task_status","list_recent_events","list_security_audit"]);
const connectorConfigs = Object.fromEntries([...readOnlyNames].map(name => [name,{enabled:true}]));
for (const item of cases) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2026-10-21", "anthropic-beta":"mcp-client-2025-11-20", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.CLAUDE_EVAL_MODEL ?? "claude-sonnet-4-5", max_tokens: 512, messages: [{ role:"user", content:item.prompt }], tools:definitions, tool_choice:{type:"auto"} })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`Claude API ${response.status}: ${JSON.stringify(payload).slice(0,700)}`);
  const chosen = (payload.content ?? []).find(x => x.type === "tool_use");
  const resolvedExpectedArguments = resolveExpected(item.expectedArguments ?? {}, dateTokens);
  const choicePass = chosen?.name === item.expectedTool && matchesExpected(chosen?.input ?? {}, resolvedExpectedArguments);
  let run = "skipped-write-or-choice-failed";
  let connectorTool = null;
  if (choicePass && item.executionPolicy === "read-only") {
    const connectorResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method:"POST",
      headers:{ "x-api-key":apiKey, "anthropic-version":"2026-10-21", "anthropic-beta":"mcp-client-2025-11-20", "content-type":"application/json" },
      body:JSON.stringify({
        model:process.env.CLAUDE_EVAL_MODEL ?? "claude-opus-5-5",
        max_tokens:512,
        messages:[{role:"user",content:item.prompt}],
        mcp_servers:[{type:"url",url:base,name:"step17",authorization_token:token}],
        tools:[{type:"mcp_toolset",mcp_server_name:"step17",default_config:{enabled:false},configs:connectorConfigs}]
      })
    });
    const connectorPayload=await connectorResponse.json();
    if(!connectorResponse.ok) throw new Error("Claude MCP connector "+connectorResponse.status+": "+JSON.stringify(connectorPayload).slice(0,700));
    const used=(connectorPayload.content??[]).find(x=>x.type==="mcp_tool_use");
    connectorTool=used?.name??null;
    run=connectorTool===item.expectedTool?"passed":"failed";
  }
  results.push({ id:item.id, expected:item.expectedTool, actual:chosen?.name ?? null, arguments:chosen?.input ?? null, expectedArguments:resolvedExpectedArguments, choice:choicePass?"pass":"fail", connectorTool, readOnlyRun:run });
}
const passed = results.filter(x=>x.choice==="pass").length;
const readOnly = results.filter(x=>x.readOnlyRun==="passed").length;
const readOnlyTotal = results.filter(x=>x.readOnlyRun!=="skipped-write-or-choice-failed").length;
console.log(JSON.stringify({ evaluatedAt:new Date().toISOString(), total:results.length, choicePassed:passed, readOnlyConnectorPassed:readOnly, readOnlyConnectorTotal:readOnlyTotal, results },null,2));
if (passed !== results.length || readOnly !== readOnlyTotal) process.exitCode = 1;
