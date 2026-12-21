import type postgres from "postgres";
import { tracing } from "cloudflare:workers";
export type IsolationTier = "shared" | "enterprise";
export interface TenantContext { userId:string; orgId:string; role:string; tier:IsolationTier; hyperdriveBinding:"HYPERDRIVE_SHARED"|"HYPERDRIVE_ENTERPRISE"; }
export interface TenantEnvelope { orgId:string; userId:string; requestId:string; }
const CLAIM_SUFFIX="/claims/organization_id";
export async function withTenantTransaction<T>(db:postgres.Sql,orgId:string,work:(tx:postgres.TransactionSql)=>Promise<T>):Promise<T>{
 return tracing.enterSpan("db.tenant_transaction", async span => {
  span.setAttributes({ "db.system":"postgresql", "tenant.organization_id":orgId });
  return db.begin(async tx=>{
   await tx.unsafe("SELECT set_config('app.tenant_id', $1, true)",[orgId]);
   return work(tx);
  }) as unknown as Promise<T>;
 });
}
export async function resolveTenantContext(db:D1Database,claims:Record<string,unknown>,organizationClaim:string):Promise<TenantContext|null>{
 const userId=typeof claims.sub==="string"?claims.sub:"";
 const orgId=typeof claims[organizationClaim]==="string"?claims[organizationClaim] as string:"";
 if(!userId||!orgId||!organizationClaim.endsWith(CLAIM_SUFFIX)) return null;
 const member=await db.prepare("SELECT role FROM member WHERE userId = ? AND organizationId = ? LIMIT 1").bind(userId,orgId).first<{role:string}>();
 if(!member)return null;
 const config=await db.prepare("SELECT tier, databaseBinding FROM tenant_config WHERE organizationId = ? LIMIT 1").bind(orgId).first<{tier:string;databaseBinding:string}>();
 const tier:IsolationTier=config?.tier==="enterprise"?"enterprise":"shared";
 const expectedBinding = tier === "enterprise" ? "HYPERDRIVE_ENTERPRISE" : "HYPERDRIVE_SHARED";
 const hyperdriveBinding = config?.databaseBinding === expectedBinding ? config.databaseBinding : expectedBinding;
 return {userId,orgId,role:member.role,tier,hyperdriveBinding};
}
export function tenantKey(ctx:Pick<TenantContext,"orgId">,...parts:string[]):string{
 const segments=[ctx.orgId,...parts];
 if(segments.some(p=>!p||p.includes(":")||p.includes("\\")||p.includes("/")))throw new Error("Invalid tenant key segment");
 return "org:"+segments.join(":");
}
export function tenantObjectName(ctx:Pick<TenantContext,"orgId"|"userId">):string{if(!ctx.orgId||!ctx.userId)throw new Error("Tenant organization and user are required");return "org:"+ctx.orgId+":user:"+ctx.userId;}
export function tenantEnvelope(ctx:Pick<TenantContext,"orgId"|"userId">,requestId=crypto.randomUUID()):TenantEnvelope{if(!ctx.orgId||!ctx.userId)throw new Error("Tenant context is incomplete");return {orgId:ctx.orgId,userId:ctx.userId,requestId};}
export function requireTenantAdmin(ctx:Pick<TenantContext,"role">):void{
 // Better Auth's organization plugin persists the owner as "owner" and administrators as "admin";
 // existing migrated memberships may also use the literal "administrator".
 if(!["admin","administrator","owner"].includes(ctx.role))throw new Error("Forbidden: company administrator role required");
}
