import { neon } from "@neondatabase/serverless";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
const url=process.env.MIGRATION_DATABASE_URL;
if(!url) throw new Error("MIGRATION_DATABASE_URL is required");
const sql=neon(url);
await sql`CREATE TABLE IF NOT EXISTS public.schema_migrations(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())`;
const files=(await readdir(resolve("db/migrations"))).filter(x=>/^\d+_[\w-]+\.sql$/.test(x)).sort();
for(const file of files){
 const version=file.split("_")[0];
 if((await sql`SELECT 1 FROM public.schema_migrations WHERE version=${version}`).length) continue;
 const source=(await readFile(resolve("db/migrations",file),"utf8")).replace(/^--.*$/gm,"");
 const statements=source.split(";").map(x=>x.trim()).filter(Boolean);
 const batch=[...statements.map(statement=>sql.query(statement)),sql`INSERT INTO public.schema_migrations(version) VALUES(${version})`];
 await sql.transaction(batch);
 console.log("Applied",file);
}
