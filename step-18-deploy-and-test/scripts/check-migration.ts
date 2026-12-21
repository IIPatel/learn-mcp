import { readFile } from "node:fs/promises";
const sql = await readFile(new URL("../db/migrations/007_semantic_search.sql", import.meta.url), "utf8");
const required = [
  "vector(1024)",
  "ENABLE ROW LEVEL SECURITY",
  "FORCE ROW LEVEL SECURITY",
  "USING (org_id = current_setting('app.tenant_id', true))",
  "WITH CHECK (org_id = current_setting('app.tenant_id', true))",
  "vector_cosine_ops",
];
for (const marker of required) {
  if (!sql.includes(marker)) throw new Error("Step 08 migration is missing: " + marker);
}
const importsSql = await readFile(new URL("../db/migrations/009_queues_imports.sql", import.meta.url), "utf8");
for (const marker of [
  "PRIMARY KEY (org_id, import_id)",
  "PRIMARY KEY (org_id, import_id, row_number)",
  "ENABLE ROW LEVEL SECURITY",
  "FORCE ROW LEVEL SECURITY",
  "current_setting('app.tenant_id', true)",
]) {
  if (!importsSql.includes(marker)) throw new Error("Step 12 import migration is missing: " + marker);
}
console.log("Step 08 semantic migration and Step 12 import migration checks passed.");
