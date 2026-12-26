# Step 18 deployment notes

Live MCP URL: pending production deployment.

## Environment and resource map

Cloudflare account: the connected third account (093099ad30747b639428dae6591d184c). The four Step 18 Hyperdrives are created here. The D1 and KV IDs currently in cloudflare.config.ts belong to the earlier account and are not present in this third account; they must be provisioned here before deployment.
Neon project: `learn-mcp-step-18` (`wild-surf-63041156`), Singapore (`aws-ap-southeast-1`).

Step 18 retains development, staging and production modes from the official step. Development is local-only (`cf dev`); it is not a third remote deployment. Its two logical tenant bindings use local JSON connection-string values. The `deploy:dev` script now runs `cf dev`, while remote deployments are staging and production only.

| Environment | Worker / mode | Auth D1 | Company-settings KV | Business database |
|---|---|---|---|---|
| Development | `learn-mcp-step-18-dev` (local development mode) | `learn-mcp-step-18-auth-dev` (`52d90ecc-9c37-4267-84dd-e40f617d4d32`) | `learn-mcp-step-18-company-settings-dev` (`24d64a58fa654f0a9a772b56d305ceef`) | Local-only Postgres binding; no remote Hyperdrive |
| Staging | `learn-mcp-step-18-staging` | `learn-mcp-step-18-auth-staging` (`df365d98-8104-4c42-9cf1-0cfbe08b6965`) | `learn-mcp-step-18-company-settings-staging` (`298c4005c7b745fc8d2fe29cc877ef5d`) | Separate shared and enterprise Neon branches |
| Production | `learn-mcp-step-18` | `learn-mcp-step-18-auth` (`6dee3721-3441-4395-8c91-dd2a76573adc`) | `learn-mcp-step-18-company-settings` (`f1706d524ce04f5d8f25255c50e350c0`) | Separate shared and enterprise Neon branches |

## Four required remote Hyperdrive connections

The application deliberately preserves Step 7's shared-versus-enterprise tenant routing. `resolveTenantContext()` reads the company's tier from D1 and chooses `HYPERDRIVE_SHARED` or `HYPERDRIVE_ENTERPRISE`. Both bindings are therefore retained for staging and production. Removing the enterprise binding would route dedicated tenants to the shared database and weaken the existing isolation model.

All four targets were verified by connecting to the branch with the designated least-privilege role and running `SELECT current_database(), current_user`. Every database is named `neondb`; the endpoint hosts below are the exact Neon compute hosts.

| Hyperdrive config name | Hyperdrive ID | Environment / tier | Neon branch | Endpoint host | Database | Role |
|---|---|---|---|---|---|
| `learn-mcp-step-18-staging-shared` | `d0fc1444044a410e8b29f51c34fc329d` | Staging / shared | `step-18-staging` | `ep-ancient-feather-bif2yn3l.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-staging-enterprise` | `ed9f4c92d1aa42a49d5d273775ad2217` | Staging / enterprise | `step-18-staging-enterprise` | `ep-autumn-dust-bidj3m67.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |
| `learn-mcp-step-18-production-shared` | `cbec728524bb49379e2b8256d8a78905` | Production / shared | `main` | `ep-super-water-bid0xc77.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-production-enterprise` | `acd2fc6b0c434da3bb6934a90e045baa` | Production / enterprise | `step-18-production-enterprise` | `ep-cold-shadow-biia1h4z.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |

For every Hyperdrive config: PostgreSQL, port `5432`, direct Neon endpoint (not `-pooler`), TLS/SSL required, caching disabled, origin connection limit `10`. All four settings were corrected and re-read from Cloudflare after creation. Use the password for the named role on that exact Neon branch. Do not reuse a role password from another branch. Never commit or share passwords.

The Step 18 `cloudflare.config.ts` now has four Hyperdrive ID slots (two per remote environment). Development uses local JSON bindings for both logical tenant tiers and has no remote Hyperdrive IDs. `deploy:dev` starts `cf dev`; only staging and production have remote deploy scripts.

The six previously provisioned Neon branches remain untouched. The development branches are currently unused by this configuration; they can be considered for cleanup separately after the Step 18 setup is validated. No earlier step's resources are changed.

## Cloudflare asynchronous resources

The third account now has three APAC D1 auth databases, three KV company-settings namespaces, and eight staging/production Queues (including their DLQs). The D1 `tenant_config` migration has been applied and verified in all three databases. The two environment-specific Workflow bindings are expected to be provisioned by the Worker deployment and are not yet present.

## Verification and release

- Step 17 source baseline: `a129cf153199a4e5ec5521300099e2ccb89ef4c0`.
- All six original Neon branch endpoints were previously verified; four staging/production targets remain required.
- Run the Step 17 test suite and security/eval checks against staging before production.
- Production smoke test: `https://learn-mcp-step-18.yolkova.workers.dev/mcp`.
- Record cross-client checks, release and rollback evidence here after deployment.

## Reflection

- What I learned:
- What was hard and how I got past it:
- What I will learn next:

## Automatic new-tenant sample data

- New user signup creates a personal organization and admin membership, then marks its D1 `tenant_config.seedStatus` as pending.
- The auth hook invokes `public.seed_tenant_demo(org_id)` against both shared and enterprise Hyperdrive databases. A transient failure leaves the status pending; the next session creation retries.
- The PostgreSQL routine copies tenant-owned customers, categories, products, orders, order items and staging rows from `demo-stockroom`, and creates default company settings and playbook rows. It uses a transaction-scoped advisory lock and is idempotent.
- The routine and all Step 18 PostgreSQL migrations (001–014) are installed on all four staging/production Neon branches. The enterprise connector role receives its own least-privilege table grants on enterprise branches.
- Verified a fresh synthetic tenant on shared and enterprise branches: 5 customers, 4 categories, 4 products, 53 orders, 61 order items, plus settings and playbook. Repeated seeding did not duplicate rows; all synthetic test rows were removed afterwards.
- D1 `tenant_config` migration 0001 now includes `seedStatus`; it will be applied when the third account's D1 databases are provisioned.


## Third-account resource IDs

- D1: dev `52d90ecc-9c37-4267-84dd-e40f617d4d32`; staging `df365d98-8104-4c42-9cf1-0cfbe08b6965`; production `6dee3721-3441-4395-8c91-dd2a76573adc`.
- KV: dev `24d64a58fa654f0a9a772b56d305ceef`; staging `298c4005c7b745fc8d2fe29cc877ef5d`; production `f1706d524ce04f5d8f25255c50e350c0`.
- Eight staging/production queues have been created with the exact names in `cloudflare.config.ts`.
- The Worker has not yet been deployed; Workflow bindings, Worker secrets and live signup verification remain outstanding.

- GitHub Actions Step 18 CI run `51963549924` passed: `typecheck:bootstrap` and all 136 tests across 22 files. The only outstanding release step is deploying the Worker and verifying the live signup path.

## Deployment handoff status (26 Dec 2026)

- Rechecked the connected third Cloudflare account: no Worker scripts, no Workflows and no Workers Builds repository connection/build token are present yet. D1/KV/Queues/Hyperdrives are provisioned, but no executable Worker has been uploaded, so there is no live signup endpoint to test.
- Cloudflare's Workers Builds API requires the Cloudflare GitHub App to be authorized/installed for the GitHub account and a Worker Build Token configured. These are account-level GitHub consent/build credentials and cannot be silently created from the existing Cloudflare OAuth connector session.
- The live smoke script's stale Step 17 labels were corrected to Step 18. CI was green before this text-only correction; rerun after next code changes.
- Next required handoff: authorize/install Cloudflare's GitHub App for the GitHub account containing `IIPatel/learn-mcp`, then connect the Step 18 Worker to branch `bootcamp/step-18-deploy-and-test` in Workers Builds. Configure the production command as `npm run deploy:production` and staging command as `npm run deploy:staging`; this uses the repository's `cf` CLI configuration, not Wrangler. After the first successful build, set the three Worker secrets and run `scripts/live-smoke.mjs` plus a fresh signup test.
