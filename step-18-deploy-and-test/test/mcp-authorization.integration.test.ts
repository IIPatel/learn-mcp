import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { createMcpProtectedRequestHandler } from "@better-auth/mcp";
import { requireScopes } from "@modelcontextprotocol/server";
import { requireTenantAdmin } from "../src/tenant";

const authOrigin = "https://learn-mcp-step-17.yolkova.workers.dev";
const issuer = `${authOrigin}/api/auth`;
const audience = `${authOrigin}/mcp`;
const jwksUrl = `${authOrigin}/.well-known/jwks.json`;
const encoder = new TextEncoder();
function b64(value: Uint8Array | ArrayBuffer): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
}
async function keyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
    true, ["sign","verify"],
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { ...jwk, kid: "step17-mcp-role-test", alg: "RS256", use: "sig" } };
}
async function token(privateKey: CryptoKey) {
  const now = Math.floor(Date.now()/1000);
  const header = b64(encoder.encode(JSON.stringify({ alg:"RS256", kid:"step17-mcp-role-test", typ:"at+jwt" })));
  const payload = b64(encoder.encode(JSON.stringify({
    iss:issuer, aud:audience, sub:"synthetic-member", azp:"step17-test-client",
    scope:"openid mcp:tools stockroom:read stockroom:write stockroom:admin stockroom:destructive",
    iat:now, exp:now+300,
    [`${authOrigin}/claims/organization_id`]:"synthetic-org",
  })));
  const input = header+"."+payload;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,encoder.encode(input));
  return input+"."+b64(signature);
}

describe("authenticated MCP admin-role enforcement", () => {
  let keys: Awaited<ReturnType<typeof keyPair>>;
  beforeAll(async()=>{ keys=await keyPair(); });
  afterEach(()=>vi.unstubAllGlobals());

  it("rejects a signed-in member on an admin-only tool even when the token carries the admin scope", async()=>{
    const trusted = keys;
    vi.stubGlobal("fetch", vi.fn(async()=>Response.json({keys:[trusted.jwk]})));
    const bearer = await token(trusted.privateKey);
    const protectedHandler = createMcpProtectedRequestHandler(
      { issuer, audience, jwksUrl, requiredScopes:["mcp:tools"], jwtVerifyOptions:{typ:"at+jwt",requiredClaims:["azp"]} },
      async (request, claims) => {
        // Same MCP SDK HTTP handler and server-side role guard used by Step 17 tools.
        const server = new McpServer({name:"step17-role-integration-test",version:"1.0.0"});
        server.registerTool("update_company_settings", {
          description:"Synthetic admin-only operation.",
          inputSchema:{},
          scopeChallenge:requireScopes("mcp:tools","stockroom:write","stockroom:admin"),
        }, async()=>{
          requireTenantAdmin({role:"member"});
          return {structuredContent:{updated:true}};
        });
        return createMcpHandler(()=>server,{legacy:"stateless"}).fetch(request,{authInfo:{
          token:bearer, clientId:"step17-test-client",
          scopes:typeof claims.scope==="string"?claims.scope.split(/\s+/).filter(Boolean):[],
          expiresAt:typeof claims.exp==="number"?claims.exp:undefined,
          resource:new URL(audience), extra:claims,
        }} as never);
      },
    );
    const response = await protectedHandler(new Request(audience,{
      method:"POST",
      headers:{authorization:`Bearer ${bearer}`,"content-type":"application/json",accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"update_company_settings"},
      body:JSON.stringify({jsonrpc:"2.0",id:17,method:"tools/call",params:{name:"update_company_settings",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}),
    }));
    const body = await response.text();
    expect(response.status, body).toBe(200);
    expect(body).toContain("Forbidden: company administrator role required");
    expect(body).toContain("isError");
  });
});
