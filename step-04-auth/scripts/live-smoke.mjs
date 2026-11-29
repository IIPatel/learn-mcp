const MCP_URL = process.env.MCP_URL ?? "https://learn-mcp-step-04.ipatel-me.workers.dev/mcp";
const origin = new URL(MCP_URL).origin;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const resourceResponse = await fetch(origin + "/.well-known/oauth-protected-resource", {
  headers: { accept: "application/json" },
  redirect: "error",
});
assert(resourceResponse.status === 200, "Protected-resource metadata did not return HTTP 200.");
const resourceMetadata = await resourceResponse.json();
assert(resourceMetadata.resource === MCP_URL, "Protected-resource metadata advertised the wrong MCP resource.");
assert(Array.isArray(resourceMetadata.authorization_servers) && resourceMetadata.authorization_servers.length > 0,
  "Protected-resource metadata did not advertise an authorization server.");

const issuer = resourceMetadata.authorization_servers[0];
const authorizationServerResponse = await fetch(issuer.replace(/\\/$/, "") + "/.well-known/oauth-authorization-server", {
  headers: { accept: "application/json" },
  redirect: "error",
});
assert(authorizationServerResponse.status === 200, "OAuth authorization-server metadata did not return HTTP 200.");
const authorizationServerMetadata = await authorizationServerResponse.json();
assert(authorizationServerMetadata.issuer === issuer, "OAuth metadata issuer did not match protected-resource discovery.");
assert(typeof authorizationServerMetadata.authorization_endpoint === "string", "OAuth metadata omitted authorization_endpoint.");
assert(typeof authorizationServerMetadata.token_endpoint === "string", "OAuth metadata omitted token_endpoint.");
assert(typeof authorizationServerMetadata.registration_endpoint === "string", "OAuth metadata omitted the enabled dynamic registration endpoint.");
assert(authorizationServerMetadata.client_id_metadata_document_supported === true,
  "OAuth metadata did not advertise the enabled CIMD client discovery profile.");

const openIdResponse = await fetch(issuer.replace(/\\/$/, "") + "/.well-known/openid-configuration", {
  headers: { accept: "application/json" },
  redirect: "error",
});
assert(openIdResponse.status === 200, "OpenID Connect discovery did not return HTTP 200.");
const openIdMetadata = await openIdResponse.json();
assert(openIdMetadata.issuer === issuer, "OpenID discovery issuer did not match OAuth issuer.");

const signInResponse = await fetch(origin + "/sign-in", { redirect: "error" });
assert(signInResponse.status === 200, "The sign-in page did not return HTTP 200.");

const initializeResponse = await fetch(MCP_URL, {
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
      clientInfo: { name: "step-04-live-smoke", version: "1.0.0" },
    },
  }),
  redirect: "error",
});
assert(initializeResponse.status === 401,
  "An unauthenticated MCP initialize request was not rejected with HTTP 401.");
const challenge = initializeResponse.headers.get("www-authenticate") ?? "";
assert(challenge.toLowerCase().includes("resource_metadata"),
  "The unauthorized response did not include protected-resource discovery metadata.");

console.log(JSON.stringify({
  ok: true,
  mcpUrl: MCP_URL,
  protectedResourceMetadata: true,
  authorizationServerMetadata: true,
  openIdDiscovery: true,
  dynamicClientRegistrationAdvertised: true,
  cimdAdvertised: true,
  signInPage: true,
  authorizationServers: resourceMetadata.authorization_servers,
  unauthenticatedInitializeRejected: true,
  challengeIncludesResourceMetadata: true,
}, null, 2));
