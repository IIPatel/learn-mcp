import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
const target = process.env.TARGET_ORG_ID;

if (!url || !target) {
  throw new Error("Set DATABASE_URL and TARGET_ORG_ID (the exact Step 18 organization ID).");
}
if (target === "demo-stockroom") {
  throw new Error("TARGET_ORG_ID cannot be the demo source tenant.");
}
if (!/^[0-9a-f-]{36}$/i.test(target)) {
  throw new Error("TARGET_ORG_ID must be a UUID.");
}

const sql = neon(url);
const [result] = await sql`SELECT public.seed_tenant_demo(${target}) AS result`;
console.log("Provisioned Step 18 demo data:", result.result);
