import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const sql = readFileSync(new URL("../db/migrations/012_event_outbox.sql", import.meta.url), "utf8");
const normalized = sql.replaceAll("  ", " ").replaceAll(" 
", "
").replaceAll("''", "'");
for (const fragment of [
  "CREATE TABLE IF NOT EXISTS public.event_outbox",
  "PRIMARY KEY (org_id,event_id)",
  "CHECK (event_name IN ('order.created','sales.threshold_reached'))",
  "ENABLE ROW LEVEL SECURITY",
  "FORCE ROW LEVEL SECURITY",
  "USING (org_id = current_setting('app.tenant_id', true))",
  "WITH CHECK (org_id = current_setting('app.tenant_id', true))",
  "WHERE published_at IS NULL"
]) assert.ok(normalized.includes(fragment), "Missing migration invariant: " + fragment);
assert.ok(!normalized.toUpperCase().includes("DROP TABLE"), "Event migration must be additive and non-destructive.");
console.log("Step 15 event migration invariants passed.");
