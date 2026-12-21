import { describe, expect, it } from "vitest";
import { assertNoRedirect, isPublicIp } from "../src/cimd-transport";

describe("CIMD egress address validation", () => {
  it.each(["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"])("accepts public unicast address %s", (address) => {
    expect(isPublicIp(address)).toBe(true);
  });

  it.each([
    "0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.1.1",
    "172.16.0.1", "192.0.2.1", "192.168.1.1", "198.51.100.1",
    "203.0.113.1", "224.0.0.1", "255.255.255.255", "::", "::1",
    "fc00::1", "fe80::1", "ff02::1", "2001:db8::1", "::ffff:127.0.0.1",
  ])("rejects special-use or non-public address %s", (address) => {
    expect(isPublicIp(address)).toBe(false);
  });
});

describe("CIMD DNS resolver redirect handling", () => {
  it("accepts a direct successful DoH response", () => {
    expect(() => assertNoRedirect(new Response("{}", { status: 200 }))).not.toThrow();
  });

  it("rejects metadata redirects explicitly while using Workers-compatible manual redirect mode", () => {
    expect(() => assertNoRedirect(new Response(null, {
      status: 302,
      headers: { location: "https://example.com/elsewhere" },
    }))).toThrow(/attempted a redirect/);
  });
});
