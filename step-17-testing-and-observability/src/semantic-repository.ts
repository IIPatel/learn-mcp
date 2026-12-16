import postgres from "postgres";
import type { TenantContext } from "./tenant";

export const PRODUCT_LEXICAL_LOOKUP_SQL = "SELECT product_id, product_name, description, catalog_price::text AS catalog_price, 1.0::float8 AS similarity FROM products WHERE org_id=$1 AND (product_id ILIKE '%' || $2 || '%' OR product_name ILIKE '%' || $2 || '%' OR description ILIKE '%' || $2 || '%') ORDER BY CASE WHEN product_id ILIKE $2 THEN 0 WHEN product_name ILIKE $2 THEN 1 ELSE 2 END LIMIT $3";
export const PRODUCT_SEMANTIC_LOOKUP_SQL = "SELECT product_id, product_name, description, catalog_price::text AS catalog_price, (1 - (description_embedding <=> $1::vector))::float8 AS similarity FROM products WHERE org_id=$2 AND description_embedding IS NOT NULL ORDER BY description_embedding <=> $1::vector LIMIT $3";

type PolicyPassage = { document_id:string; document_name:string; line:number; content:string; similarity:number };
type ProductRow = { product_id:string; product_name:string; description:string; catalog_price:string; similarity:number };
type PassageInput = { line:number; content:string };

export function createSemanticRepository(connectionString:string, tenant:Pick<TenantContext,"orgId">) {
  const db=postgres(connectionString,{max:4,prepare:false,idle_timeout:20,connect_timeout:10});
  async function withTenant<T>(work:(tx:postgres.TransactionSql)=>Promise<T>):Promise<T> {
    return db.begin(async tx=>{
      await tx.unsafe("SELECT set_config('app.tenant_id', $1, true)",[tenant.orgId]);
      return work(tx);
    }) as unknown as Promise<T>;
  }
  return {
    searchPolicy(vector:string,limit=3):Promise<PolicyPassage[]> {
      return withTenant(tx=>tx.unsafe(
        "SELECT p.document_id, d.document_name, p.line, p.content, (1 - (p.embedding <=> $1::vector))::float8 AS similarity FROM policy_passages p JOIN policy_documents d USING (org_id, document_id) WHERE p.org_id = $2 ORDER BY p.embedding <=> $1::vector LIMIT $3",
        [vector,tenant.orgId,limit],
      )) as unknown as Promise<PolicyPassage[]>;
    },
    findProducts(query:string,vector:string|null,limit:number):Promise<{lexical:ProductRow[];semantic:ProductRow[]}> {
      return withTenant(async tx=>{
        const lexical=await tx.unsafe(PRODUCT_LEXICAL_LOOKUP_SQL,[tenant.orgId,query,limit]);
        const semantic=vector?await tx.unsafe(PRODUCT_SEMANTIC_LOOKUP_SQL,[vector,tenant.orgId,limit]):[];
        return {lexical,semantic};
      }) as unknown as Promise<{lexical:ProductRow[];semantic:ProductRow[]}>;
    },
    upsertPolicyDocument(documentId:string,documentName:string,passages:PassageInput[],vectors:string[]):Promise<void> {
      return withTenant(async tx=>{
        await tx.unsafe("INSERT INTO policy_documents (org_id, document_id, document_name, version) VALUES ($1,$2,$3,1) ON CONFLICT (org_id,document_id) DO UPDATE SET document_name=EXCLUDED.document_name, version=policy_documents.version+1, created_at=now()",[tenant.orgId,documentId,documentName]);
        await tx.unsafe("DELETE FROM policy_passages WHERE org_id=$1 AND document_id=$2",[tenant.orgId,documentId]);
        for(let i=0;i<passages.length;i++) await tx.unsafe(
          "INSERT INTO policy_passages (org_id,document_id,line,content,embedding) VALUES ($1,$2,$3,$4,$5::vector)",
          [tenant.orgId,documentId,passages[i].line,passages[i].content,vectors[i]],
        );
      });
    },
  };
}
