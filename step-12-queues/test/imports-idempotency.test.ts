import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "../src/types";

const fakeState = vi.hoisted(() => {
  const reservations = new Map<string, { importId: string; totalRows: number; requestHash: string }>();
  type FakeTx = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Array<Record<string, unknown>>>;\n  const tx: FakeTx = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join(" ");
    if (sql.includes("set_config")) return [];
    if (sql.includes("INSERT INTO imports")) {
      const [orgId, importId, userId, idempotencyKey, requestHash, totalRows] = values as [string, string, string, string, string, number];
      const key = [orgId, userId, idempotencyKey].join("|");
      if (reservations.has(key)) return [];
      reservations.set(key, { importId, totalRows, requestHash });
      return [{ import_id: importId }];
    }
    if (sql.includes("SELECT import_id AS")) {
      const [orgId, userId, idempotencyKey] = values as [string, string, string];
      const existing = reservations.get([orgId, userId, idempotencyKey].join("|"));
      return existing ? [{ importId: existing.importId, totalRows: existing.totalRows, requestHash: existing.requestHash }] : [];
    }
    throw new Error("Unexpected SQL in idempotency repository test: " + sql);
  };
  const db = { begin: async (callback: (tx: FakeTx) => Promise<unknown>) => callback(tx) };
  return { reservations, db };
});

vi.mock("postgres", () => ({ default: vi.fn(() => fakeState.db) }));

import { createImportRepository } from "../src/imports";

const identity = (organizationId = "org-a", userId = "user-a"): Identity => ({
  organizationId,
  userId,
  role: "admin",
});

describe("request-level import idempotency repository", () => {
  beforeEach(() => fakeState.reservations.clear());

  it("reserves the first request and returns the same import ID for a replay", async () => {
    const repository = createImportRepository("postgres://unit-test", identity());
    const first = await repository.createOrGet("import-original", 2, "request-key-001", "a".repeat(64));
    const replay = await repository.createOrGet("import-new-random-id", 2, "request-key-001", "a".repeat(64));

    expect(first).toEqual({ importId: "import-original", created: true });
    expect(replay).toEqual({ importId: "import-original", created: false });
    expect(fakeState.reservations.size).toBe(1);
  });

  it("rejects reuse of the same key with different CSV content", async () => {
    const repository = createImportRepository("postgres://unit-test", identity());
    await repository.createOrGet("import-original", 2, "request-key-001", "a".repeat(64));
    await expect(repository.createOrGet("import-second", 2, "request-key-001", "b".repeat(64)))
      .rejects.toThrow(/different CSV content/);
    expect(fakeState.reservations.size).toBe(1);
  });

  it("scopes the same idempotency key independently by company and user", async () => {
    const first = await createImportRepository("postgres://unit-test", identity("org-a", "user-a"))
      .createOrGet("import-a", 1, "request-key-001", "a".repeat(64));
    const otherCompany = await createImportRepository("postgres://unit-test", identity("org-b", "user-a"))
      .createOrGet("import-b", 1, "request-key-001", "a".repeat(64));
    const otherUser = await createImportRepository("postgres://unit-test", identity("org-a", "user-b"))
      .createOrGet("import-c", 1, "request-key-001", "a".repeat(64));

    expect([first.importId, otherCompany.importId, otherUser.importId]).toEqual(["import-a", "import-b", "import-c"]);
    expect(fakeState.reservations.size).toBe(3);
  });
});
