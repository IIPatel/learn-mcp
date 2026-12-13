import { neon } from "@neondatabase/serverless";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const targets = [
  ["shared", process.env.MIGRATION_DATABASE_URL_SHARED],
  ["enterprise", process.env.MIGRATION_DATABASE_URL_ENTERPRISE],
  ["default", process.env.MIGRATION_DATABASE_URL],
] as const;
const active = targets.filter((entry): entry is readonly [string, string] => Boolean(entry[1]));
if (!active.length) throw new Error("Set MIGRATION_DATABASE_URL_SHARED and MIGRATION_DATABASE_URL_ENTERPRISE (or MIGRATION_DATABASE_URL).");
const files = (await readdir(resolve("db/migrations"))).filter((name) => /^\d+_[\w-]+\.sql$/.test(name)).sort();

for (const [label, url] of active) {
  const sql = neon(url);
  await sql`CREATE TABLE IF NOT EXISTS public.schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  for (const file of files) {
    const version = file.split("_")[0];
    if ((await sql`SELECT 1 FROM public.schema_migrations WHERE version=${version}`).length) continue;
    const source = (await readFile(resolve("db/migrations", file), "utf8")).replace(/^--.*$/gm, "");
    const statements = source.split(";").map((statement) => statement.trim()).filter(Boolean);
    const batch = [...statements.map((statement) => sql.query(statement)), sql`INSERT INTO public.schema_migrations(version) VALUES(${version})`];
    await sql.transaction(batch);
    console.log(`[${label}] Applied ${file}`);
  }
  await sql.end();
}
