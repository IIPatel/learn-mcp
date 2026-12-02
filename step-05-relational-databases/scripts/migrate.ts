import { neon } from "@neondatabase/serverless";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
const url=process.env.DATABASE_URL;if(!url)throw new Error("DATABASE_URL is required");
const sql=neon(url);
await sql`CREATE TABLE IF NOT EXISTS public.schema_migrations(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())`;
for(const file of (await readdir(resolve("db/migrations"))).filter(x=>/^\d+_[\w-]+\.sql$/.test(x)).sort()){
 const version=file.split("_")[0];if((await sql`SELECT 1 FROM public.schema_migrations WHERE version=${version}`).length)continue;
 const source=(await readFile(resolve("db/migrations",file),"utf8").replace(/^--.*$/gm,""));
 for(const statement of source.split(";").map(x=>x.trim()).filter(Boolean))await sql.query(statement);
 await sql`INSERT INTO public.schema_migrations(version) VALUES(${version})`;console.log("Applied",file);
}
