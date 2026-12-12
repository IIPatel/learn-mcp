# Step 14 deployment

Worker: `learn-mcp-step-14`  
Endpoint: `https://learn-mcp-step-14.yolkova.workers.dev/mcp`  
Git branch: `bootcamp/step-14-tasks`

## Isolated Cloudflare resources (second account)

- D1: `learn-mcp-step-14-auth` — `2f382fec-c37f-4253-af5b-e8a688331fba`
- KV: `learn-mcp-step-14-company-settings` — `a889c95a74464e7f8fe61184e6291477`
- Queue: `learn-mcp-step-14-order-imports`
- Dead-letter queue: `learn-mcp-step-14-order-imports-dlq`
- Workflow: `generate-sales-report-step-14`
- Durable Object: `UserState`
- Shared Hyperdrive: `learn-mcp-step-14-shared` — `a5cf42d6bb29487882ca8d50f6ebea22`
- Enterprise Hyperdrive: `learn-mcp-step-14-enterprise` — `090f77f01e004a4c976e7c2cd30dd050`

## Isolated Neon resources

- Project: `learn-mcp-step-14` — `gentle-firefly-09639264`
- Shared branch: `step-14-shared` — `br-lucky-hall-biz2zjud`
- Enterprise branch: `step-14-enterprise` — `br-silent-moon-bic36c23`
- Baseline branch: `step-14` — `br-super-brook-biopyae8`
- Both Hyperdrive configurations use the dedicated `mcp_step14` role, PostgreSQL on port 5432, database `neondb`, caching disabled, and a 20-connection limit.

Migrations 001–011, including the durable task schema, are applied to both shared and enterprise branches. The deployed Worker has the D1 authentication schema, both Hyperdrive bindings, both secret bindings, the Workflow, Durable Object, primary queue producer/consumer, and dead-letter queue consumer.

## Deployment verification

The GitHub Actions workflow for this branch runs dependency installation, typechecking, widget checks, all unit tests, and the Cloudflare build before deployment. It then verifies protected-resource discovery, the unauthenticated `/mcp` challenge, and a secret-protected runtime database check through both Hyperdrive bindings. The database check confirms that both branches are reachable by the Worker and that the `orders`, `mcp_tasks`, and `report_jobs` tables exist.

The initial Worker secrets are generated during first deployment and supplied through a temporary, permission-restricted secrets file. The migration diagnostic secret is rotated during subsequent deployments and masked in CI logs. Secret values are never committed.

## Company data bootstrap

The fixture data initially belongs to the reserved `demo-stockroom` source tenant. After the first Step 14 user signs in and creates a company, obtain that exact organization UUID from the Step 14 D1 `organization` table. Run `npm run db:seed-company` once against each Neon tier branch with `DATABASE_URL` set to that branch's database-owner connection string and `TARGET_ORG_ID` set to the new company UUID. The seed script refuses to merge into a company that already has sales rows. Do not use `demo-stockroom` as the target.

The initial Step 14 tenant fixture has now been created and seeded on both the shared and enterprise branches. Verification confirmed 5 customers, 4 categories, 4 products, 53 orders, 61 order_items, 53 staging.flat_sales rows and 61 staging.sales_1nf rows for the target tenant on each branch. The reserved demo-stockroom source rows were left unchanged. Do not rerun the seed against this tenant: the seed script intentionally refuses to merge into a company that already has sales rows. No task or report rows were created by the seed.
