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
