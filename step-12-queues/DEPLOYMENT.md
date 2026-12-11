# Step 12 deployment

Worker: `learn-mcp-step-12`
Endpoint: `https://learn-mcp-step-12.ipatel-me.workers.dev/mcp`

## Queues

- Producer/consumer queue: `learn-mcp-step-12-order-imports`
- Dead-letter queue: `learn-mcp-step-12-order-imports-dlq`
- Consumer batch size: 10 queue messages (each message carries up to 50 CSV rows).
- Maximum retries: 3, then the failed message moves to the dead-letter queue.
- Batch timeout: 5 seconds; retry delay: 10 seconds.
- The dead-letter queue has its own consumer, which records the affected rows as failed.

## Import contract

CSV header: `customer_id,product_id,quantity,order_date`

Each row is one order line. The producer validates the CSV structure and 500-row/180-KB limits, creates a tenant-owned import record, splits rows into batches of 50, and returns the import ID without waiting for the consumer.

Each message carries the Step 7 tenant envelope (`orgId`, `userId`, `requestId`). The consumer re-resolves current membership and role from D1 for every message, checks that the import belongs to the same company and user, and routes to the shared or enterprise Hyperdrive binding. A removed user or revoked import role causes remaining rows to be marked refused. Valid rows are written in one Neon transaction per 50-row message. The composite key `(org_id, import_id, row_number)` and deterministic order IDs make duplicate delivery idempotent. Invalid customer/product IDs, quantity or date are recorded as row-level failures.

## Shared infrastructure constraints

- The Step 12 D1 binding reuses the Step 11 authentication database because the Cloudflare account had reached its D1 database quota (10 databases). This keeps the existing user/company identity available without deleting or modifying an earlier step's Worker.
- Step 12 has its own KV namespace: `learn-mcp-step-12-company-settings`.
- Hyperdrive reuses the existing Step 11 shared and enterprise configurations because the Neon project had reached its branch limit. Migration `009_queues_imports.sql` was applied additively to both `neondb` and `step09_enterprise` on Neon branch `step-10`; `schema_migrations` records version `009` in both databases.
- No Step 11 Worker code or deployment was changed. Secrets are stored as Cloudflare Worker secrets and are not committed.

## Build and deployment

- Git branch: `bootcamp/step-12-queues`.
- Cloudflare Worker Builds trigger: `Step 12 Queues deployment`.
- Build command: `bun run typecheck && bun run test:security && bun run check:migration && bun run build`.
- Deploy command: `bunx cf deploy --prebuilt --force`.
- Build root: `step-12-queues`.

## Verification still required before tagging

- [ ] Successful Cloudflare Build and live `/mcp` endpoint check.
- [ ] Run a valid + invalid CSV import and verify row-level status.
- [ ] Verify duplicate delivery does not increase the order count.
- [ ] Verify a user's membership/role is re-checked between batches and remaining work is refused after revocation.
- [ ] Verify dead-letter consumer marks its rows failed.
- [ ] Claude and ChatGPT end-to-end evidence and screenshots.
