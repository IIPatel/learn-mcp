import postgres from "postgres";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.WORKERS_AI_API_TOKEN;
if (!accountId || !token) throw new Error("Set CLOUDFLARE_ACCOUNT_ID and WORKERS_AI_API_TOKEN.");

const sharedUrl = process.env.DATABASE_URL_SHARED;
const enterpriseUrl = process.env.DATABASE_URL_ENTERPRISE;
const sharedOrgId = process.env.ORG_SHARED_ID;
const enterpriseOrgId = process.env.ORG_ENTERPRISE_ID;
if (sharedUrl && !sharedOrgId) throw new Error("Set ORG_SHARED_ID to the exact organization ID from D1 membership.");
if (enterpriseUrl && !enterpriseOrgId) throw new Error("Set ORG_ENTERPRISE_ID to the exact organization ID for the enterprise database.");

const sharedPolicies = [
  { id:"discount-policy", name:"Sales Discount Policy", rules:["The standard maximum discount for a new or existing customer is 15 percent.","Any discount above 15 percent requires written approval from the sales manager before the quote is sent."] },
  { id:"returns-policy", name:"Returns Policy", rules:["Unopened products may be returned within 30 calendar days of delivery with proof of purchase.","Opened products are not returnable unless they are damaged or defective on arrival."] },
  { id:"credit-policy", name:"Customer Credit Policy", rules:["Approved business customers may purchase on net 30 payment terms from the invoice date.","New customers and customers without an approved credit account must pay before shipment."] },
];
const enterprisePolicies = [
  { id:"discount-policy", name:"Stockroom Discount Policy", rules:["The standard maximum discount for Stockroom customers is 10 percent.","Any discount above 10 percent requires written approval from a company administrator before the quote is sent."] },
  { id:"returns-policy", name:"Stockroom Returns Policy", rules:["Unopened Stockroom products may be returned within 14 calendar days of delivery with proof of purchase.","Opened products are not returnable unless they are damaged or defective on arrival."] },
  { id:"credit-policy", name:"Stockroom Credit Policy", rules:["Approved Stockroom business customers may purchase on net 15 payment terms from the invoice date.","New Stockroom customers must pay in full before shipment; no credit is extended before approval."] },
];

const targets: Array<{url:string;orgId:string;policies:typeof sharedPolicies}> = [];
if (sharedUrl && sharedOrgId) targets.push({url:sharedUrl,orgId:sharedOrgId,policies:sharedPolicies});
if (enterpriseUrl && enterpriseOrgId) targets.push({url:enterpriseUrl,orgId:enterpriseOrgId,policies:enterprisePolicies});
if (!targets.length) throw new Error("Set DATABASE_URL_SHARED + ORG_SHARED_ID and/or DATABASE_URL_ENTERPRISE + ORG_ENTERPRISE_ID.");

async function embed(texts: string[]): Promise<number[][]> {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/baai/bge-m3`, {
    method:"POST", headers:{ authorization:`Bearer ${token}`, "content-type":"application/json" }, body:JSON.stringify({text:texts}),
  });
  if (!response.ok) throw new Error(`Workers AI failed: HTTP ${response.status}`);
  const payload = await response.json() as {success?:boolean;result?:{data?:number[][]}};
  const vectors = payload.result?.data;
  if (!payload.success || !vectors || vectors.length!==texts.length || vectors.some(v=>v.length!==1024 || v.some(n=>!Number.isFinite(n)))) throw new Error("Workers AI returned invalid 1,024-dimensional embeddings.");
  return vectors;
}
function vector(values:number[]):string{return "["+values.join(",")+"]";}

for (const target of targets) {
  const db=postgres(target.url,{max:2,prepare:false});
  try {
    await db.begin(async tx=>{
      await tx.unsafe("SELECT set_config('app.tenant_id',$1,true)",[target.orgId]);
      for (const policy of target.policies) {
        await tx.unsafe("INSERT INTO policy_documents(org_id,document_id,document_name,version) VALUES($1,$2,$3,1) ON CONFLICT(org_id,document_id) DO UPDATE SET document_name=EXCLUDED.document_name,version=policy_documents.version+1,created_at=now()",[target.orgId,policy.id,policy.name]);
        await tx.unsafe("DELETE FROM policy_passages WHERE org_id=$1 AND document_id=$2",[target.orgId,policy.id]);
        const vectors=await embed(policy.rules);
        for(let i=0;i<policy.rules.length;i++) await tx.unsafe("INSERT INTO policy_passages(org_id,document_id,line,content,embedding) VALUES($1,$2,$3,$4,$5::vector)",[target.orgId,policy.id,i+1,policy.rules[i],vector(vectors[i])]);
      }
      const products=await tx.unsafe("SELECT product_id,description FROM products WHERE org_id=$1 AND description<>''",[target.orgId]) as Array<{product_id:string;description:string}>;
      for(let offset=0;offset<products.length;offset+=32){
        const batch=products.slice(offset,offset+32), vectors=await embed(batch.map(p=>p.description));
        for(let i=0;i<batch.length;i++) await tx.unsafe("UPDATE products SET description_embedding=$1::vector WHERE org_id=$2 AND product_id=$3",[vector(vectors[i]),target.orgId,batch[i].product_id]);
      }
    });
    console.log(`Embedded policies and products for tenant ${target.orgId} in ${target.url.replace(/:\/\/[^@]+@/,"//[redacted]@")}`);
  } finally { await db.end(); }
}
