import { describe, expect, it } from "vitest";
import { clientDisplayHost } from "../src/pages";

describe("OAuth consent client display", () => {
  it("shows the host for URL-based CIMD client identifiers", () => {
    expect(clientDisplayHost("https://client.example/app")).toBe("client.example");
  });

  it("preserves opaque Dynamic Client Registration identifiers", () => {
    expect(clientDisplayHost("client_opaque_123456")).toBe("client_opaque_123456");
  });
});


describe("signed OAuth query extraction", () => {
  it("preserves every parameter named by Better Auth's ba_param allowlist", async () => {
    const url = new URL("https://auth.example/sign-up");
    url.searchParams.set("client_id", "https://client.example/metadata");
    url.searchParams.set("redirect_uri", "https://client.example/callback");
    url.searchParams.set("scope", "openid profile mcp:tools");
    url.searchParams.set("exp", "1790000000");
    url.searchParams.set("ba_iat", "1789999400000");
    url.searchParams.set("sig", "signature-value");
    for (const name of ["client_id", "redirect_uri", "scope", "exp", "ba_iat", "ba_param"]) {
      url.searchParams.append("ba_param", name);
    }
    url.searchParams.set("campaign", "not-signed-and-must-be-dropped");

    const { signedOAuthQuery } = await import("../src/pages");
    const extracted = new URLSearchParams(signedOAuthQuery(new Request(url))!);
    expect(extracted.get("client_id")).toBe("https://client.example/metadata");
    expect(extracted.get("redirect_uri")).toBe("https://client.example/callback");
    expect(extracted.get("scope")).toBe("openid profile mcp:tools");
    expect(extracted.get("exp")).toBe("1790000000");
    expect(extracted.get("ba_iat")).toBe("1789999400000");
    expect(extracted.get("sig")).toBe("signature-value");
    expect(extracted.getAll("ba_param")).toEqual(["client_id", "redirect_uri", "scope", "exp", "ba_iat", "ba_param"]);
    expect(extracted.has("campaign")).toBe(false);
  });

  it("rejects a URL without a signature or signed-parameter allowlist", async () => {
    const { signedOAuthQuery } = await import("../src/pages");
    expect(signedOAuthQuery(new Request("https://auth.example/sign-up?client_id=x"))).toBeNull();
    expect(signedOAuthQuery(new Request("https://auth.example/sign-up?sig=x"))).toBeNull();
  });
});
