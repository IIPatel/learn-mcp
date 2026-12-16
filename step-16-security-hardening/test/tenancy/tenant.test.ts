import {describe,expect,it} from "vitest";
import {tenantEnvelope,tenantKey,tenantObjectName,requireTenantAdmin} from "../../src/tenant";
const a={orgId:"company-a",userId:"user-a",role:"admin"},b={orgId:"company-b",userId:"user-b",role:"member"};
describe("tenant-scoped primitives",()=>{
 it("namespaces KV keys",()=>{expect(tenantKey(a,"settings")).toBe("org:company-a:settings");expect(tenantKey(a,"settings")).not.toBe(tenantKey(b,"settings"));});
 it("rejects malformed key segments",()=>{expect(()=>tenantKey(a,"../settings")).toThrow();expect(()=>tenantKey(a,"x:y")).toThrow();});
 it("names Durable Objects by company and user",()=>{expect(tenantObjectName(a)).toBe("org:company-a:user:user-a");});
 it("isolates identical user IDs across companies",()=>{expect(tenantObjectName({orgId:"company-a",userId:"same"})).not.toBe(tenantObjectName({orgId:"company-b",userId:"same"}));});
 it("creates tenant envelopes",()=>{expect(tenantEnvelope(a,"req-1")).toEqual({orgId:"company-a",userId:"user-a",requestId:"req-1"});});
 it("enforces admin role",()=>{expect(()=>requireTenantAdmin(a)).not.toThrow();expect(()=>requireTenantAdmin(b)).toThrow(/administrator/);});
});
