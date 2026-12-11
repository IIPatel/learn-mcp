# Step 14 deployment

Worker: `learn-mcp-step-14`
Endpoint: `https://learn-mcp-step-14.yolkova.workers.dev/mcp`
Git branch: `bootcamp/step-14-tasks`

## Isolated resources

- D1: `learn-mcp-step-14-auth` — `2f382fec-c37f-4253-af5b-e8a688331fba`
- KV: `learn-mcp-step-14-company-settings` — `a889c95a74464e7f8fe61184e6291477`
- Queue: `learn-mcp-step-14-order-imports`
- Dead-letter queue: `learn-mcp-step-14-order-imports-dlq`
- Neon project: `learn-mcp-step-14` — `gentle-firefly-09639264`
- Neon shared branch: `step-14-shared` — `br-lucky-hall-biz2zjud`
- Neon enterprise branch: `step-14-enterprise` — `br-silent-moon-bic36c23`
- Neon baseline branch: `step-14` — `br-super-brook-biopyae8`

Migrations 001–011 have been applied to the shared and enterprise branches. The Step 14 task table is protected by row-level security and scoped to `org_id`.

The migration fixtures initially belong to the reserved `demo-stockroom` source tenant. After the first Step 14 user signs in and creates a company, obtain that exact organization UUID from the Step 14 D1 `organization` table. Run `npm run db:seed-company` once against each Neon tier branch with `DATABASE_URL` set to that branch's owner connection string and `TARGET_ORG_ID` set to the UUID. The seed script refuses to merge into a company that already has sales rows. Do not use `demo-stockroom` as the target.

## Remaining deployment prerequisite

Cloudflare Hyperdrive validates the Neon username/password during configuration creation. The Cloudflare API rejected placeholder credentials, and the connector safety boundary does not permit forwarding privileged database credentials between the Neon and Cloudflare accounts. Create two Hyperdrive configs in the second Cloudflare account using the branch credentials, with query caching disabled. On both Neon branches, set a strong password for the `mcp_connector` role (the shared role already has LOGIN; enable LOGIN on enterprise) using the Neon SQL editor. Use the same password on both branches and do not paste it into ChatGPT: `ALTER ROLE mcp_connector WITH LOGIN PASSWORD '<your strong password>';`.

- `learn-mcp-step-14-shared` → `step-14-shared`, database role `mcp_connector`
- `learn-mcp-step-14-enterprise` → `step-14-enterprise`, database owner role `neondb_owner`

Then replace the two placeholder IDs in `cloudflare.config.ts` with the resulting Hyperdrive IDs. Do not reuse Step 13 Hyperdrive IDs. Shared host: `ep-cold-pond-bi26zpvu-pooler.c-5.ap-southeast-1.aws.neon.tech`. Enterprise host: `ep-red-mode-biyorzfm-pooler.c-5.ap-southeast-1.aws.neon.tech`. Both use port `5432`, database `neondb`, user `mcp_connector`, and TLS. Send only the resulting Hyperdrive config IDs back here, never the password. The worker is not considered deployed until those bindings are real and the deployment smoke test passes.

## Validation and deployment

The Step 14 GitHub Actions workflow runs dependency installation, typechecking, unit tests and the Cloudflare build. Deployment and authenticated MCP verification follow after the dedicated Hyperdrive bindings and Worker secrets are configured.

Secrets required by the Worker: `BETTER_AUTH_SECRET` and `MIGRATION_SECRET`. They must be set in Cloudflare and must not be committed.
