const DEFAULT_MCP_URL = "https://learn-mcp-step-15.yolkova.workers.dev/mcp";
const MCP_URL = process.env.MCP_URL ?? DEFAULT_MCP_URL;
const EXPECTED_HOST = "learn-mcp-step-15.yolkova.workers.dev";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function describeResponse(response, body) {
  return { status: response.status, contentType: response.headers.get("content-type"), location: response.headers.get("location"), bodyPreview: body.slice(0, 600) };
}
async function readJson(response, label) {
  const body = await response.text();
  let value;
  try { value = JSON.parse(body); } catch { throw new Error(label + " did not return JSON: " + JSON.stringify(describeResponse(response, body))); }
  if (!response.ok) throw new Error(label + " returned HTTP " + response.status + ": " + JSON.stringify(value).slice(0,800));
  return value;
}
async function rpcResult(response, label) {
  const body = await response.text();
  if (!response.ok) throw new Error(label + " returned HTTP " + response.status + ": " + JSON.stringify(describeResponse(response, body)));
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const data = body.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).filter(Boolean);
    assert(data.length > 0, label + " returned an empty event stream.");
    return JSON.parse(data[data.length - 1]);
  }
  return JSON.parse(body);
}
const parsedUrl = new URL(MCP_URL);
assert(parsedUrl.protocol === "https:" && parsedUrl.hostname === EXPECTED_HOST && parsedUrl.pathname === "/mcp" && !parsedUrl.search && !parsedUrl.hash,
  "MCP_URL must be the Step 15 workers.dev /mcp endpoint with no query or fragment. Received: " + MCP_URL);
const origin = parsedUrl.origin;

// Public OAuth discovery and sign-in page.
const resourceResponse = await fetch(origin + "/.well-known/oauth-protected-resource/mcp", { headers:{accept:"application/json"}, redirect:"manual" });
const resourceMetadata = await readJson(resourceResponse, "Protected-resource metadata");
assert(resourceMetadata.resource === MCP_URL, "Protected-resource metadata advertised " + resourceMetadata.resource + "; expected " + MCP_URL + ".");
assert(Array.isArray(resourceMetadata.authorization_servers) && resourceMetadata.authorization_servers.length > 0, "Protected-resource metadata did not advertise an authorization server.");
const issuer = resourceMetadata.authorization_servers[0];
const authorizationServerUrl = issuer.replace(/\/$/, "") + "/.well-known/oauth-authorization-server/api/auth";
const authorizationServerResponse = await fetch(authorizationServerUrl, { headers:{accept:"application/json"}, redirect:"manual" });
const authorizationServerMetadata = await readJson(authorizationServerResponse, "OAuth authorization-server metadata");
assert(authorizationServerMetadata.issuer === issuer, "OAuth metadata issuer did not match discovered issuer.");
for (const key of ["authorization_endpoint","token_endpoint","registration_endpoint"]) assert(typeof authorizationServerMetadata[key] === "string", "OAuth metadata omitted " + key + ".");
assert(authorizationServerMetadata.client_id_metadata_document_supported === true, "OAuth metadata did not advertise CIMD.");
const advertisedScopes = authorizationServerMetadata.scopes_supported ?? null;
const advertisedGrants = authorizationServerMetadata.grant_types_supported ?? null;
assert(Array.isArray(advertisedScopes) && advertisedScopes.includes("offline_access") && advertisedScopes.includes("mcp:tools"), "OAuth metadata omitted required scopes.");
assert(Array.isArray(advertisedGrants) && advertisedGrants.includes("authorization_code") && advertisedGrants.includes("refresh_token"), "OAuth metadata omitted required grants.");
const signInResponse = await fetch(origin + "/sign-in", { redirect:"manual" });
assert(signInResponse.status === 200, "Sign-in page returned HTTP " + signInResponse.status + ".");

// Unauthenticated MCP must return a resource-metadata OAuth challenge.
const initializeRequest = {
  jsonrpc:"2.0", id:1, method:"initialize",
  params:{protocolVersion:"2026-07-28",capabilities:{},clientInfo:{name:"step-15-live-smoke",version:"1.0.0"}}
};
const unauthenticatedResponse = await fetch(MCP_URL, {
  method:"POST",
  headers:{"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28"},
  body:JSON.stringify(initializeRequest),redirect:"manual"
});
const challenge = unauthenticatedResponse.headers.get("www-authenticate") ?? "";
assert(unauthenticatedResponse.status === 401, "Unauthenticated initialize returned HTTP " + unauthenticatedResponse.status + ", expected 401.");
assert(challenge.toLowerCase().includes("resource_metadata"), "401 response omitted resource_metadata in WWW-Authenticate.");

// Optional authenticated MCP and Events-extension smoke test.
let authenticatedMcp = {status:"not_run",reason:"Set MCP_ACCESS_TOKEN locally after completing OAuth in a trusted client."};
if (process.env.MCP_ACCESS_TOKEN) {
  const headers = {
    authorization:"Bearer " + process.env.MCP_ACCESS_TOKEN,
    "content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28"
  };
  const initialized = await fetch(MCP_URL,{method:"POST",headers,body:JSON.stringify(initializeRequest),redirect:"manual"});
  const initializeResult = await rpcResult(initialized,"Authenticated MCP initialize");
  assert(initializeResult.jsonrpc==="2.0" && initializeResult.id===1 && initializeResult.result?.serverInfo,"Authenticated initialize returned an unexpected JSON-RPC response.");
  const toolsResult = await rpcResult(await fetch(MCP_URL,{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/list",params:{}}),redirect:"manual"}),"Authenticated tools/list");
  const toolNames=(toolsResult.result?.tools??[]).map(tool=>tool.name);
  for (const required of ["subscribe_to_events","list_recent_events","start_sales_report","get_report_status"]) assert(toolNames.includes(required),"Missing Step 15 tool: "+required);
  const eventList = await rpcResult(await fetch(MCP_URL,{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:3,method:"events/list",params:{}}),redirect:"manual"}),"Events list");
  const eventNames=(eventList.result?.events??[]).map(event=>event.name);
  assert(eventNames.includes("order.created") && eventNames.includes("sales.threshold_reached"),"Events list omitted a supported event type.");
  assert(eventList.result.events.every(event=>event.delivery?.includes("poll")),"An event advertised an unsupported delivery mode.");
  const poll = await rpcResult(await fetch(MCP_URL,{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:4,method:"events/poll",params:{name:"order.created",arguments:{},cursor:null}}),redirect:"manual"}),"Initial Events poll");
  assert(poll.result?.resultType==="complete" && Array.isArray(poll.result.events) && typeof poll.result.cursor==="string","Initial Events poll did not return a complete response and cursor.");
  authenticatedMcp={status:"passed",serverInfo:initializeResult.result.serverInfo,toolCount:toolNames.length,eventNames,initialPoll:"passed"};
}
console.log(JSON.stringify({
  preflight:"passed",mcpUrl:MCP_URL,protectedResourceMetadata:"passed",authorizationServerMetadata:"passed",
  advertisedScopes,advertisedGrants,signInPage:"passed",unauthenticatedInitializeChallenge:"passed",authenticatedMcp
},null,2));
