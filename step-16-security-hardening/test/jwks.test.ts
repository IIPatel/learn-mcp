import { describe, expect, it } from "vitest";
import { toPublicJwks } from "../src/jwks";

describe("Step 15 public JWKS projection", () => {
  it("publishes only public Ed25519 material with the persisted key id and signing metadata", () => {
    const result = toPublicJwks([{
      id: "step14-key-1",
      alg: "EdDSA",
      publicKey: JSON.stringify({
        kty: "OKP",
        crv: "Ed25519",
        x: "public-coordinate",
      }),
    }]);

    expect(result).toEqual({
      keys: [{
        kty: "OKP",
        crv: "Ed25519",
        x: "public-coordinate",
        kid: "step14-key-1",
        alg: "EdDSA",
        use: "sig",
        key_ops: ["verify"],
      }],
    });
  });

  it("returns an empty key set when no signing keys exist", () => {
    expect(toPublicJwks([])).toEqual({ keys: [] });
  });

  it("refuses to expose a record containing private key parameters", () => {
    expect(() => toPublicJwks([{
      id: "bad-key",
      alg: "EdDSA",
      publicKey: JSON.stringify({
        kty: "OKP",
        crv: "Ed25519",
        x: "public-coordinate",
        d: "private-coordinate",
      }),
    }])).toThrow(/Private key material/);
  });

  it("rejects malformed public key JSON", () => {
    expect(() => toPublicJwks([{
      id: "bad-key",
      alg: "EdDSA",
      publicKey: "{not-json",
    }])).toThrow(/not valid JSON/);
  });

  it("rejects unsupported or incomplete public JWKs", () => {
    expect(() => toPublicJwks([{
      id: "bad-key",
      alg: "EdDSA",
      publicKey: JSON.stringify({ kty: "OKP", crv: "Ed25519" }),
    }])).toThrow(/supported public key material/);
  });
});
