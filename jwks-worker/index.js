const PRIVATE_JWK_MEMBERS = ["d", "p", "q", "dp", "dq", "qi", "oth", "k"];

function projectPublicKeys(records) {
  const keys = records.map((record) => {
    if (!record.id || !record.alg || !record.publicKey) throw new Error("Incomplete signing-key record.");
    let jwk;
    try {
      const parsed = JSON.parse(record.publicKey);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      jwk = parsed;
    } catch {
      throw new Error("Stored public signing key is not valid JSON.");
    }
    if (PRIVATE_JWK_MEMBERS.some((member) => member in jwk)) {
      throw new Error("Private key material is not permitted in public JWKS.");
    }
    const supported =
      (jwk.kty === "OKP" && typeof jwk.crv === "string" && typeof jwk.x === "string") ||
      (jwk.kty === "EC" && typeof jwk.crv === "string" && typeof jwk.x === "string" && typeof jwk.y === "string") ||
      (jwk.kty === "RSA" && typeof jwk.n === "string" && typeof jwk.e === "string");
    if (!supported) throw new Error("Unsupported or incomplete public JWK.");
    return { ...jwk, kid: record.id, alg: record.alg, use: "sig", key_ops: ["verify"] };
  });
  return { keys };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/.well-known/jwks.json") return new Response("Not found", { status: 404 });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    }
    try {
      const result = await env.AUTH_DB
        .prepare("SELECT id, alg, publicKey FROM jwks ORDER BY createdAt DESC")
        .all();
      const body = JSON.stringify(projectPublicKeys(result.results ?? []));
      return new Response(request.method === "HEAD" ? null : body, {
        status: 200,
        headers: {
          "content-type": "application/jwk-set+json; charset=utf-8",
          "cache-control": "public, max-age=60, s-maxage=60",
          "x-content-type-options": "nosniff",
          "content-length": String(new TextEncoder().encode(body).byteLength)
        }
      });
    } catch (error) {
      console.error(JSON.stringify({
        event: "jwks_read_failed",
        errorName: error instanceof Error ? error.name : "UnknownError"
      }));
      return Response.json({ error: "jwks_unavailable" }, {
        status: 503,
        headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" }
      });
    }
  }
};
