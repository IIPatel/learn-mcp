import { beforeAll, describe, expect, it, vi, afterEach } from "vitest";
import { createMcpProtectedRequestHandler } from "@better-auth/mcp";

const authOrigin = "https://learn-mcp-step-14.yolkova.workers.dev";
const issuer = `${authOrigin}/api/auth`;
const audience = "https://learn-mcp-step-15.yolkova.workers.dev/mcp";
const jwksUrl = `${issuer}/jwks`;
const encoder = new TextEncoder();

function base64url(value: Uint8Array | ArrayBuffer): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
}

async function makeKeyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { ...jwk, kid: "step14-test-key", alg: "RS256", use: "sig" } };
}

async function signToken(privateKey: CryptoKey, overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(encoder.encode(JSON.stringify({ alg: "RS256", kid: "step14-test-key", typ: "at+jwt" })));
  const payload = base64url(encoder.encode(JSON.stringify({
    iss: issuer, aud: audience, sub: "user-a", azp: "test-client",
    scope: "openid mcp:tools", iat: now, exp: now + 300,
    [`${authOrigin}/claims/organization_id`]: "org-a",
    ...overrides,
  })));
  const input = `${header}.${payload}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, encoder.encode(input));
  return `${input}.${base64url(signature)}`;
}

function makeHandler(callback = async (_request: Request, claims: Record<string, unknown>) =>
  Response.json({ sub: claims.sub })) {
  return createMcpProtectedRequestHandler(
    {
      issuer, audience, jwksUrl,
      requiredScopes: ["mcp:tools"],
      jwtVerifyOptions: { typ: "at+jwt", requiredClaims: ["azp"] },
    },
    callback,
  );
}

describe("Step 14-issued access tokens at the Step 15 resource boundary", () => {
  let trustedKeys: Awaited<ReturnType<typeof makeKeyPair>>;
  let attackerKeys: Awaited<ReturnType<typeof makeKeyPair>>;
  beforeAll(async () => {
    trustedKeys = await makeKeyPair();
    attackerKeys = await makeKeyPair();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("accepts a correctly signed, unexpired Step 15 audience token with mcp:tools", async () => {
    const keys = trustedKeys;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [keys.jwk] })));
    const token = await signToken(keys.privateKey);
    const response = await makeHandler()(new Request(audience, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sub: "user-a" });
  });

  it("rejects an invalid signature", async () => {
    const trusted = trustedKeys;
    const attacker = attackerKeys;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [trusted.jwk] })));
    const token = await signToken(attacker.privateKey);
    const response = await makeHandler()(new Request(audience, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(401);
  });

  it("rejects a token from a different issuer", async () => {
    const keys = await makeKeyPair();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [keys.jwk] })));
    const token = await signToken(keys.privateKey, { iss: "https://attacker.example/api/auth" });
    const response = await makeHandler()(new Request(audience, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(401);
  });

  it("rejects a token whose audience is Step 14 rather than Step 15", async () => {
    const keys = await makeKeyPair();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [keys.jwk] })));
    const token = await signToken(keys.privateKey, { aud: `${issuer}/mcp` });
    const response = await makeHandler()(new Request(audience, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const keys = await makeKeyPair();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [keys.jwk] })));
    const token = await signToken(keys.privateKey, { exp: Math.floor(Date.now() / 1000) - 60 });
    const response = await makeHandler()(new Request(audience, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(401);
  });

  it("rejects a token without the required mcp:tools scope", async () => {
    const keys = await makeKeyPair();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ keys: [keys.jwk] })));
    const token = await signToken(keys.privateKey, { scope: "openid profile" });
    const response = await makeHandler()(new Request(audience, {
      method: "POST", headers: { authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(403);
  });
});
