import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";

type Question={org:string;database?:"shared"|"enterprise";query:string;expected:{document:string;line:number}|"abstain"};
type Passage={org:string;document:string;line:number;content:string};
const evaluations=JSON.parse(await readFile(new URL("../evals/retrieval.json",import.meta.url),"utf8")) as {threshold:number;questions:Question[]};
const fixtures=JSON.parse(await readFile(new URL("../evals/passages.json",import.meta.url),"utf8")) as Passage[];
const mode=process.env.EMBEDDING_MODE??"test";
const threshold=mode==="test"?0.12:Number(process.env.RETRIEVAL_THRESHOLD??evaluations.threshold);
const token=process.env.WORKERS_AI_API_TOKEN,account=process.env.CLOUDFLARE_ACCOUNT_ID;
const urls={shared:process.env.DATABASE_URL_SHARED,enterprise:process.env.DATABASE_URL_ENTERPRISE};
function deterministic(text:string):number[]{const v=new Array<number>(1024).fill(0);for(const word of text.toLowerCase().match(/[a-z0-9]+/g)??[]){const h=createHash("sha256").update(word).digest();const i=h.readUInt32BE(0)%1024;v[i]+=1;}const n=Math.sqrt(v.reduce((s,x)=>s+x*x,0))||1;return v.map(x=>x/n);}
async function embed(text:string):Promise<number[]>{if(mode==="test")return deterministic(text);if(!token||!account)throw new Error("Real evaluation requires WORKERS_AI_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.");const r=await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/baai/bge-m3`,{method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},body:JSON.stringify({text:[text]})});if(!r.ok)throw new Error("Workers AI HTTP "+r.status);const j=await r.json() as {result?:{data?:number[][]}};const v=j.result?.data?.[0];if(!v||v.length!==1024)throw new Error("Invalid embedding dimensions");return v;}
function cosine(a:number[],b:number[]):number{let dot=0,aa=0,bb=0;for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}return dot/(Math.sqrt(aa*bb)||1);}
const answered=evaluations.questions.filter(q=>q.expected!=="abstain");const abstain=evaluations.questions.filter(q=>q.expected==="abstain");
let found=0,abstained=0;
if(mode==="test"){
 for(const q of evaluations.questions){const candidates=fixtures.filter(p=>p.org===q.org).map(p=>({p,score:cosine(deterministic(q.query),deterministic(p.content))})).sort((a,b)=>b.score-a.score).slice(0,3);if(q.expected==="abstain"){if(!candidates.length||candidates[0].score<threshold)abstained++;}else if(candidates.some(x=>x.p.document===q.expected.document&&x.p.line===q.expected.line))found++;}
}else{
 for(const q of evaluations.questions){const url=urls[q.database??"shared"];if(!url)throw new Error("Missing database URL for "+(q.database??"shared"));const db=postgres(url,{max:1,prepare:false});try{const v=await embed(q.query);const vec="["+v.join(",")+"]";const rows=await db.begin(async tx=>{await tx.unsafe("SELECT set_config('app.tenant_id',$1,true)",[q.org]);return tx.unsafe("SELECT document_id,line,content,(1-(embedding <=> $1::vector))::float8 AS similarity FROM policy_passages WHERE org_id=$2 ORDER BY embedding <=> $1::vector LIMIT 3",[vec,q.org]);}) as Array<{document_id:string;line:number;similarity:number}>;if(q.expected==="abstain"){if(!rows.length||Number(rows[0].similarity)<threshold)abstained++;}else if(rows.some(x=>x.document_id===q.expected.document&&x.line===q.expected.line))found++;}finally{await db.end();}}
}
const foundRate=found/answered.length,abstainRate=abstained/abstain.length;
console.log(JSON.stringify({mode,threshold,foundInTopThree:{correct:found,total:answered.length,rate:foundRate},correctAbstentions:{correct:abstained,total:abstain.length,rate:abstainRate}},null,2));
if(found!==answered.length||abstained!==abstain.length)process.exitCode=1;
