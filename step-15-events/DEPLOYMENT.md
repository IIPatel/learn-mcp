# Step 15 deployment

Worker: `learn-mcp-step-15`  
MCP endpoint: `https://learn-mcp-step-15.yolkova.workers.dev/mcp`  
Git branch: `bootcamp/step-15-events`

## Resources

- D1 authentication database: shared with verified Step 14 — `learn-mcp-step-14-auth` (`2f382fec-c37f-4253-af5b-e8a688331fba`).
- Company settings KV: shared with verified Step 14 — `learn-mcp-step-14-company-settings` (`a889c95a74464e7f8fe61184e6291477`).
- Queues: `learn-mcp-step-15-order-imports`, `learn-mcp-step-15-order-imports-dlq`, `learn-mcp-step-15-business-events`, `learn-mcp-step-15-business-events-dlq`.
- Workflow: `generate-sales-report-step-15`.
- Durable Object: `UserState` (SQLite storage; namespace created from the Worker export/migration).
- Shared Hyperdrive: `learn-mcp-step-15-shared` — `d5c7a2832fbb465dbe63947bda1ffda9`.
- Enterprise Hyperdrive: `learn-mcp-step-15-enterprise` — `5a9ec2212e7147359f4064dc29b4c2c7`.

## Neon

Project `learn-mcp-step-14` (`gentle-firefly-09639264`) is reused with isolated copy-on-write branches:

- Shared: `step-15-shared` — `br-late-heart-bigpzmqs`, parent `step-14-shared`.
- Enterprise: `step-15-enterprise` — `br-solitary-field-bixx6b44`, parent `step-14-enterprise`.

Migration `db/migrations/012_event_outbox.sql` is applied to both branches. Verification confirms forced RLS, the tenant-isolation policy, and `mcp_step14` SELECT/INSERT/UPDATE privileges without TRUNCATE. The copied Step 14 tenant fixtures are already present; do not reseed.

## Event pipeline

1. `create_order` inserts `order.created` and, on a monthly threshold crossing, `sales.threshold_reached` into `event_outbox` in the same Neon transaction as the order.
2. The one-minute scheduled Worker selects each active tenant's shared/enterprise Hyperdrive, publishes pending outbox rows to `learn-mcp-step-15-business-events`, and marks rows published only after Queue acceptance.
3. The Queue consumer rechecks active D1 membership and fans out to each member's company-scoped `UserState` DO. DO storage deduplicates event IDs and stores subscriptions, recent deliveries and last monthly threshold delivered.
4. `events/poll` also backfills committed outbox rows from Neon before advancing its cursor. Poll and order creation share a company advisory lock; `clock_timestamp()` provides a safe watermark, including during quiet periods. This prevents delayed Queue delivery from falling behind a client cursor.
5. MCP Events advertises the poll mode only. `events/list` and `events/poll` are protocol requests; `subscribe_to_events` and `list_recent_events` are the fallback tools for clients without Events support. Push and webhook are not advertised.

## Validation and release gate

Every push to `bootcamp/step-15-events` runs validation only: PostgreSQL 17 migration/RLS/idempotency tests, TypeScript, unit tests and `cf build`. A deployment is a separate manual `workflow_dispatch` and requires `deploy=true`; this prevents documentation-only pushes or ordinary commits from redeploying production. The first release supplies `BETTER_AUTH_SECRET` and `MIGRATION_SECRET` through a temporary mode-0600 secrets file; later releases rotate only `MIGRATION_SECRET` through the Cloudflare secret API. After deployment, the workflow verifies both OAuth discovery paths, the sign-in page, the unauthenticated MCP 401 challenge, both Neon Hyperdrive bindings including `event_outbox`, Claude CIMD authorization, and outbound CIMD metadata transport.

For authenticated protocol verification, set a short-lived `MCP_ACCESS_TOKEN` locally and run `npm run test:remote` with `MCP_URL=https://learn-mcp-step-15.yolkova.workers.dev/mcp`. This checks the tool list, `events/list`, and an initial `events/poll`. Never commit or print secrets or access tokens.
