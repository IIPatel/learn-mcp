export type StoredJwksRecord = {
  id: string;
  alg: string;
  publicKey: string;
};

const PRIVATE_JWK_MEMBERS = ["d", "p", "q", "dp", "dq", "qi", "oth", "k"] as const;

/**
 * Convert Better Auth's stored public-key records into a standards-compliant
 * JWKS. The database's privateKey column is deliberately never selected.
 */
export function toPublicJwks(records: StoredJwksRecord[]): { keys: Record<string, unknown>[] } {
  const keys = records.map((record) => {
    if (!record.id || !record.alg || !record.publicKey) {
      throw new Error("Incomplete signing-key record.");
    }
    let jwk: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(record.publicKey);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Public key is not a JSON object.");
      }
      jwk = parsed as Record<string, unknown>;
    } catch {
      throw new Error("Stored public signing key is not valid JSON.");
    }

    if (PRIVATE_JWK_MEMBERS.some((member) => member in jwk)) {
      throw new Error("Private key material is not permitted in the public JWKS.");
    }

    const hasPublicMaterial =
      (jwk.kty === "OKP" && typeof jwk.crv === "string" && typeof jwk.x === "string") ||
      (jwk.kty === "EC" && typeof jwk.crv === "string" && typeof jwk.x === "string" && typeof jwk.y === "string") ||
      (jwk.kty === "RSA" && typeof jwk.n === "string" && typeof jwk.e === "string");
    if (!hasPublicMaterial) {
      throw new Error("Stored JWK does not contain supported public key material.");
    }

    return {
      ...jwk,
      kid: record.id,
      alg: record.alg,
      use: "sig",
      key_ops: ["verify"],
    };
  });

  return { keys };
}

export async function readPublicJwks(db: D1Database): Promise<{ keys: Record<string, unknown>[] }> {
  const result = await db
    .prepare("SELECT id, alg, publicKey FROM jwks ORDER BY createdAt DESC")
    .all<StoredJwksRecord>();
  return toPublicJwks(result.results ?? []);
}
