# Step 11 deployment

Worker: `learn-mcp-step-11`
Endpoint: `https://learn-mcp-step-11.ipatel-me.workers.dev/mcp`

This step adds the SQLite-backed `UserState` Durable Object. Its deterministic name is derived only from the verified tenant and user IDs: `org:<orgId>:user:<userId>`.

The Step 11 Worker has its own D1 authentication database and KV namespace. The Hyperdrive bindings currently point to the existing Step 10 Neon configurations because the Neon project refused a new branch with `branches limit exceeded`. Treat the shared Neon database as shared infrastructure, not as proof that a newly registered company already has demo rows.

## New-company data provisioning

Better Auth signup creates the company and owner membership in the Step 11 D1 database. That creates the tenant identity; it does **not** automatically create matching rows in Neon. Shared-tier routing defaults to `HYPERDRIVE_SHARED` when no `tenant_config` row exists.

After a company is created, copy the demo fixture rows to that exact company's `org_id` using `npm run db:seed-company`. Set `TARGET_ORG_ID` to the UUID from the Step 11 D1 `organization.id` row (cross-checked against its `member.organizationId`), and `DATABASE_URL` to the Step 11 shared Neon database connection. Never use an org ID from another Step, another company, or the `demo-stockroom` source tenant.

The seed script:
- refuses the demo source tenant and refuses to merge into a company that already has sales data;
- copies customers, categories, products, orders, order items and staging fixtures in one Neon transaction;
- preserves product descriptions **and** `description_embedding`, which the `find_products` semantic search needs;
- is safe to rerun after a failed transaction because the copy is atomic.

Do not commit `DATABASE_URL` or put it in source control. Verify product/customer counts using the exact target `org_id` before testing order creation.

Required Worker secrets: `BETTER_AUTH_SECRET` and `MIGRATION_SECRET`. They must be set on the Step 11 Worker, not committed to this repository.

The Cloudflare Build trigger validates the UI bundle, TypeScript, Vitest suite and deploys the Worker from the isolated Step 11 branch.

The order submission uses the draft UUID as the Neon order ID, so a retry after a successful database write but before draft cleanup resolves to the same order rather than creating a duplicate.
