import { describe, expect, it } from "vitest";
import { resolveTenantContext } from "../src/tenant";

function fakeD1(activeUserId: string, activeOrgId: string): D1Database {
  return {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first() {
              if (sql.includes("FROM member")) {
                const [userId, orgId] = values;
                return userId === activeUserId && orgId === activeOrgId ? { role: "admin" } : null;
              }
              if (sql.includes("FROM tenant_config")) return { tier: "shared", databaseBinding: "HYPERDRIVE_SHARED" };
              return null;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

const claim = "https://learn-mcp-step-16.yolkova.workers.dev/claims/organization_id";

describe("Step 16 tenant authorization", () => {
  it("resolves an active user/company membership", async () => {
    const tenant = await resolveTenantContext(fakeD1("user-a", "org-a"), {
      sub: "user-a", [claim]: "org-a",
    }, claim);
    expect(tenant).toMatchObject({ userId: "user-a", orgId: "org-a", role: "admin" });
  });

  it("denies a token naming another company's organization", async () => {
    const tenant = await resolveTenantContext(fakeD1("user-a", "org-a"), {
      sub: "user-a", [claim]: "org-b",
    }, claim);
    expect(tenant).toBeNull();
  });

  it("denies a user who is not a member, even when the organization claim is valid", async () => {
    const tenant = await resolveTenantContext(fakeD1("user-a", "org-a"), {
      sub: "user-b", [claim]: "org-a",
    }, claim);
    expect(tenant).toBeNull();
  });
  it("ignores company identifiers supplied alongside the signed organization claim", async () => {
    const tenant = await resolveTenantContext(fakeD1("user-a", "company-a"), {
      sub: "user-a",
      [claim]: "company-a",
      organizationId: "company-b",
      companyId: "company-c",
      orgId: "company-d",
    }, claim);
    expect(tenant).toMatchObject({ orgId: "company-a", userId: "user-a" });
  });

});
