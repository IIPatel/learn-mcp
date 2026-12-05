import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  resolveTenantContext,
  tenantEnvelope,
  tenantKey,
  tenantObjectName,
  requireTenantAdmin,
} from "../../src/tenant";

type Member = { role: string };
type Config = { tier: string; databaseBinding: string };

function fakeDb(members: Map<string, Member>, configs: Map<string, Config>): D1Database {
  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            first: async () => sql.includes("SELECT role")
              ? members.get(`${String(values[0])}:${String(values[1])}`) ?? null
              : configs.get(String(values[0])) ?? null,
          };
        },
      };
    },
  } as unknown as D1Database;
}

const claim = "https://learn-mcp-step-07.ipatel-me.workers.dev/claims/organization_id";
const members = () => new Map<string, Member>([
  ["user-a:company-a", { role: "admin" }],
  ["user-b:company-b", { role: "member" }],
  ["user-shared:company-a", { role: "admin" }],
  ["user-shared:company-b", { role: "member" }],
]);
const configs = () => new Map<string, Config>([
  ["company-a", { tier: "shared", databaseBinding: "HYPERDRIVE_SHARED" }],
  ["company-b", { tier: "enterprise", databaseBinding: "HYPERDRIVE_ENTERPRISE" }],
]);

describe("required two-company isolation checks", () => {
  it("resolves two companies independently from their verified token claims", async () => {
    const db = fakeDb(members(), configs());
    const a = await resolveTenantContext(db, { sub: "user-a", [claim]: "company-a" }, claim);
    const b = await resolveTenantContext(db, { sub: "user-b", [claim]: "company-b" }, claim);

    expect(a).toMatchObject({ userId: "user-a", orgId: "company-a", tier: "shared" });
    expect(b).toMatchObject({ userId: "user-b", orgId: "company-b", tier: "enterprise" });
    expect(a?.hyperdriveBinding).toBe("HYPERDRIVE_SHARED");
    expect(b?.hyperdriveBinding).toBe("HYPERDRIVE_ENTERPRISE");
  });

  it("does not let a member switch to a company absent from their membership", async () => {
    const db = fakeDb(members(), configs());
    const forgedSelection = await resolveTenantContext(
      db, { sub: "user-a", [claim]: "company-b" }, claim,
    );
    expect(forgedSelection).toBeNull();
  });

  it("supports a user with two memberships while keeping each token bound to one company", async () => {
    const db = fakeDb(members(), configs());
    const a = await resolveTenantContext(db, { sub: "user-shared", [claim]: "company-a" }, claim);
    const b = await resolveTenantContext(db, { sub: "user-shared", [claim]: "company-b" }, claim);
    expect(a?.orgId).toBe("company-a");
    expect(b?.orgId).toBe("company-b");
  });

  it("denies a removed member on the next request", async () => {
    const activeMembers = members();
    const db = fakeDb(activeMembers, configs());
    expect(await resolveTenantContext(db, { sub: "user-a", [claim]: "company-a" }, claim)).not.toBeNull();
    activeMembers.delete("user-a:company-a");
    expect(await resolveTenantContext(db, { sub: "user-a", [claim]: "company-a" }, claim)).toBeNull();
  });

  it("uses the current role after an administrator is demoted", async () => {
    const activeMembers = members();
    const db = fakeDb(activeMembers, configs());
    activeMembers.set("user-a:company-a", { role: "member" });
    const context = await resolveTenantContext(db, { sub: "user-a", [claim]: "company-a" }, claim);
    expect(context?.role).toBe("member");
    expect(() => requireTenantAdmin(context!)).toThrow(/administrator role required/);
  });

  it("isolates settings cache keys and Durable Object names by company", () => {
    const a = { orgId: "company-a" };
    const b = { orgId: "company-b" };
    expect(tenantKey(a, "settings")).toBe("org:company-a:settings");
    expect(tenantKey(b, "settings")).toBe("org:company-b:settings");
    expect(tenantKey(a, "settings")).not.toBe(tenantKey(b, "settings"));
    expect(tenantObjectName(a)).not.toBe(tenantObjectName(b));
  });

  it("carries the tenant and user in a background-work envelope", () => {
    expect(tenantEnvelope({ orgId: "company-a", userId: "user-a" }, "request-1"))
      .toEqual({ orgId: "company-a", userId: "user-a", requestId: "request-1" });
  });

  it("rejects an unrecognized organization-claim namespace", async () => {
    const result = await resolveTenantContext(
      fakeDb(members(), configs()), { sub: "user-a", evil_org: "company-a" }, "evil_org",
    );
    expect(result).toBeNull();
  });
});

const workerSource = readFileSync(new URL("../../src/index.ts", import.meta.url), "utf8");

describe("MCP tenant input boundary", () => {
  it("does not accept a company or user ID in any registered tool input schema", () => {
    const schemas = [...workerSource.matchAll(/inputSchema:\\s*\\{([\\s\\S]*?)\\}\\s*,\\s*annotations/g)]
      .map((match) => match[1]);
    expect(schemas.length).toBeGreaterThan(0);
    for (const schema of schemas) {
      expect(schema).not.toMatch(/\\b(?:orgId|organizationId|userId)\\s*:/);
    }
  });

  it("has no resource or prompt handlers outside the tenant-scoped tool boundary", () => {
    expect(workerSource).not.toMatch(/server\\.registerResource\\s*\\(/);
    expect(workerSource).not.toMatch(/server\\.registerPrompt\\s*\\(/);
  });
});
