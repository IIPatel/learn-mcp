import { describe, expect, it } from "vitest";
import { resolveTenantContext } from "../../src/tenant";

function fakeDb(member: {role:string}|null, config: {tier:string;databaseBinding:string}|null): D1Database {
  return {
    prepare(sql: string) {
      return {
        bind() {
          return {
            first: async () => sql.includes("SELECT role") ? member : config,
          };
        },
      };
    },
  } as unknown as D1Database;
}
const claim="https://learn-mcp-step-07.ipatel-me.workers.dev/claims/organization_id";

describe("verified tenant context",()=>{
  it("resolves current membership and shared routing from the signed token",async()=>{
    const ctx=await resolveTenantContext(fakeDb({role:"member"},{tier:"shared",databaseBinding:"HYPERDRIVE_SHARED"}),{sub:"user-a",[claim]:"org-a"},claim);
    expect(ctx).toMatchObject({userId:"user-a",orgId:"org-a",role:"member",tier:"shared",hyperdriveBinding:"HYPERDRIVE_SHARED"});
  });
  it("denies a removed member on the next request",async()=>{
    expect(await resolveTenantContext(fakeDb(null,{tier:"shared",databaseBinding:"HYPERDRIVE_SHARED"}),{sub:"user-a",[claim]:"org-a"},claim)).toBeNull();
  });
  it("uses the current role, so a demoted admin is no longer an admin",async()=>{
    const ctx=await resolveTenantContext(fakeDb({role:"member"},{tier:"shared",databaseBinding:"HYPERDRIVE_SHARED"}),{sub:"user-a",[claim]:"org-a"},claim);
    expect(ctx?.role).toBe("member");
  });
  it("selects the dedicated binding only for an enterprise tenant",async()=>{
    const ctx=await resolveTenantContext(fakeDb({role:"admin"},{tier:"enterprise",databaseBinding:"HYPERDRIVE_ENTERPRISE"}),{sub:"user-a",[claim]:"org-enterprise"},claim);
    expect(ctx?.hyperdriveBinding).toBe("HYPERDRIVE_ENTERPRISE");
  });
  it("does not trust an arbitrary binding name from the routing catalogue",async()=>{
    const ctx=await resolveTenantContext(fakeDb({role:"admin"},{tier:"enterprise",databaseBinding:"UNTRUSTED"}),{sub:"user-a",[claim]:"org-enterprise"},claim);
    expect(ctx?.hyperdriveBinding).toBe("HYPERDRIVE_ENTERPRISE");
  });
  it("rejects a company claim from an unrecognized namespace",async()=>{
    expect(await resolveTenantContext(fakeDb({role:"admin"},null),{sub:"user-a",evil_org:"org-b"},"evil_org")).toBeNull();
  });
});
