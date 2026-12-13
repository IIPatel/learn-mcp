import { readFile } from "node:fs/promises";
import postgres from "postgres";
type Case={org:string;query:string;expectedProductId:string};
const cases=JSON.parse(await readFile(new URL("../evals/product-codes.json",import.meta.url),"utf8")) as Case[];
const url=process.env.DATABASE_URL_SHARED,account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.WORKERS_AI_API_TOKEN;
if(!url||!account||!token)throw new Error("Set DATABASE_URL_SHARED, CLOUDFLARE_ACCOUNT_ID and WORKERS_AI_API_TOKEN.");
const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/baai/bge-m3`,{method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},body:JSON.stringify({text:cases.map(x=>x.query)})});
if(!response.ok)throw new Error("Workers AI HTTP "+response.status);
const payload=await response.json() as {result?:{data?:number[][]}};
const vectors=payload.result?.data;
if(!vectors||vectors.length!==cases.length||vectors.some(v=>v.length!==1024))throw new Error("Invalid embedding dimensions.");
const db=postgres(url,{max:1,prepare:false});
let semanticTop1=0,semanticTop3=0,lexicalExact=0,hybridTop1=0;
try{
 for(let i=0;i<cases.length;i++){
  const c=cases[i],vector="["+vectors[i].join(",")+"]";
  const result=await db.begin(async tx=>{
   await tx.unsafe("SELECT set_config('app.tenant_id',$1,true)",[c.org]);
   const semantic=await tx.unsafe("SELECT product_id FROM products WHERE org_id=$1 AND description_embedding IS NOT NULL ORDER BY description_embedding <=> $2::vector LIMIT 3",[c.org,vector]) as Array<{product_id:string}>;
   const lexical=await tx.unsafe("SELECT product_id FROM products WHERE org_id=$1 AND product_id ILIKE $2 LIMIT 1",[c.org,c.query]) as Array<{product_id:string}>;
   return {semantic,lexical};
  });
  const semanticRank=result.semantic.findIndex(x=>x.product_id===c.expectedProductId);
  if(semanticRank===0)semanticTop1++;if(semanticRank>=0)semanticTop3++;
  if(result.lexical.some(x=>x.product_id===c.expectedProductId))lexicalExact++;
  if(result.lexical[0]?.product_id===c.expectedProductId||result.semantic[0]?.product_id===c.expectedProductId)hybridTop1++;
 }
}finally{await db.end();}
const metrics={cases:cases.length,semanticOnly:{top1:semanticTop1,top3:semanticTop3},lexicalExact,hybridTop1};
console.log(JSON.stringify(metrics,null,2));
if(lexicalExact!==cases.length||hybridTop1!==cases.length)process.exitCode=1;
