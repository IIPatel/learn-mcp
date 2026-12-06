import { describe, expect, it } from "vitest";
import { vectorLiteral } from "../../src/semantic";

describe("pgvector embedding boundary", () => {
  it("accepts exactly 1,024 finite dimensions", () => {
    const vector = vectorLiteral(new Array(1024).fill(0.125));
    expect(vector.startsWith("[")).toBe(true);
    expect(vector.endsWith("]")).toBe(true);
    expect(vector.slice(1,-1).split(",")).toHaveLength(1024);
  });

  it("rejects a vector with the wrong dimension count", () => {
    expect(() => vectorLiteral(new Array(1023).fill(0))).toThrow(/1,024/);
  });

  it("rejects non-finite vector values", () => {
    const vector = new Array(1024).fill(0);
    vector[17] = Number.NaN;
    expect(() => vectorLiteral(vector)).toThrow(/finite/);
  });
});
