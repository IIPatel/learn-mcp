# Step 12 deployment

Worker: `learn-mcp-step-12`
Endpoint: `https://learn-mcp-step-12.ipatel-me.workers.dev/mcp`

## Queues

- Producer/consumer queue: `learn-mcp-step-12-order-imports`
- Dead-letter queue: `learn-mcp-step-12-order-imports-dlq`
- Consumer batch size: 10 queue messages (each message carries up to 50 CSV rows).
- Maximum retries: 3, then the failed message moves to the dead-letter queue.
- Batch timeout: 5 seconds; retry delay: 10 seconds.
- The dead-letter queue has its own consumer, which records affected rows as failed.

## Import contract

CSV header: `customer_id,product_id,quantity,order_date`

The producer validates the CSV structure and 500-row/180-KB limits, creates a tenant-owned import record, splits rows into batches of 50, and returns the import ID without waiting for the consumer.

Each message carries the verified Step 7 tenant envelope (`orgId`, `userId`, `requestId`). The consumer resolves current company membership and role from D1 for every message, checks that the import belongs to the same company and user, and routes to the shared or enterprise Hyperdrive binding. A removed user or revoked import role causes remaining rows to be marked refused. Valid rows are written transactionally. The composite key `(org_id, import_id, row_number)` and deterministic order IDs make duplicate delivery idempotent. Invalid customer/product IDs, quantity or date are recorded as row-level failures.

## Infrastructure

- Step 12 uses its own D1 authentication database, isolated from Step 11's authentication state.
- Step 12 has its own company-settings KV namespace and queue/DLQ.
- The existing shared and enterprise Hyperdrive configurations are reused because the Neon project is at its branch limit. Migration `009_queues_imports.sql` was applied additively to both shared and enterprise databases on the existing Neon `step-10` branch.
- No Step 11 Worker code or deployment was changed. Secrets are stored as Cloudflare Worker secrets and are not committed.

## Build and deployment

- Git branch: `bootcamp/step-12-queues`.
- Cloudflare Workers Build: `Step 12 Queues deployment`.
- Build command: `bun run typecheck && bun run test:security && bun run check:migration && bun run build`.
- Deploy command: `bunx cf deploy --prebuilt --force`.
- Build root: `step-12-queues`.

## Verification

- [x] Cloudflare build and deployment completed successfully.
- [x] Authenticated MCP connection and CSV import/status tested in Claude.
- [x] Authenticated MCP connection and CSV import/status tested in ChatGPT.
- [x] Row-level validation: one valid row imported and three invalid rows reported with reasons in each client.
- [ ] Replay a queue message and verify duplicate delivery does not create a second order.
- [ ] Revoke membership during a multi-message import and verify remaining batches are refused.
- [ ] Exercise the retry limit and verify the dead-letter consumer records failed rows.
