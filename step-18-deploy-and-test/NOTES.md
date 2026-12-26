# Step 18 deployment notes

Live MCP URL: pending production deployment.

## Environment and resource map

Cloudflare account: the connected second account.
Neon project: `learn-mcp-step-18` (`wild-surf-63041156`), Singapore (`aws-ap-southeast-1`).

Step 18 retains development, staging and production modes from the official step. Development is local-only (`cf dev`); it is not a third remote deployment. Its two logical tenant bindings use local JSON connection-string values. The `deploy:dev` script now runs `cf dev`, while remote deployments are staging and production only.

| Environment | Worker / mode | Auth D1 | Company-settings KV | Business database |
|---|---|---|---|---|
| Development | `learn-mcp-step-18-dev` (local development mode) | `learn-mcp-step-18-auth-dev` (`9e935b59-e883-4565-afba-bbcd11b44b3a`) | `learn-mcp-step-18-company-settings-dev` (`7841a9bca687457b9bd14faf0af246d8`) | Local-only Postgres binding; no remote Hyperdrive |
| Staging | `learn-mcp-step-18-staging` | `learn-mcp-step-18-auth-staging` (`9f1ce244-3d01-4fad-9d89-f0b9b9aac354`) | `learn-mcp-step-18-company-settings-staging` (`7d5ac88a5ea541dcbea4dedf1be7a913`) | Separate shared and enterprise Neon branches |
| Production | `learn-mcp-step-18` | `learn-mcp-step-18-auth` (`021bcbfc-cc42-4bbb-8ba8-3681181b07eb`) | `learn-mcp-step-18-company-settings` (`f73218680bf040d3aca109cc301bb6ce`) | Separate shared and enterprise Neon branches |

## Four required remote Hyperdrive connections

The application deliberately preserves Step 7's shared-versus-enterprise tenant routing. `resolveTenantContext()` reads the company's tier from D1 and chooses `HYPERDRIVE_SHARED` or `HYPERDRIVE_ENTERPRISE`. Both bindings are therefore retained for staging and production. Removing the enterprise binding would route dedicated tenants to the shared database and weaken the existing isolation model.

All four targets were verified by connecting to the branch with the designated least-privilege role and running `SELECT current_database(), current_user`. Every database is named `neondb`; the endpoint hosts below are the exact Neon compute hosts.

| Hyperdrive config name | Environment / tier | Neon branch | Endpoint host | Database | Role |
|---|---|---|---|---|---|
| `learn-mcp-step-18-staging-shared` | Staging / shared | `step-18-staging` | `ep-ancient-feather-bif2yn3l.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-staging-enterprise` | Staging / enterprise | `step-18-staging-enterprise` | `ep-autumn-dust-bidj3m67.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |
| `learn-mcp-step-18-production-shared` | Production / shared | `main` | `ep-super-water-bid0xc77.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-production-enterprise` | Production / enterprise | `step-18-production-enterprise` | `ep-cold-shadow-biia1h4z.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |

For every Hyperdrive config: PostgreSQL, port `5432`, TLS/SSL required, caching disabled, origin connection limit `10`. Use the password for the named role on that exact Neon branch. Do not reuse a role password from another branch. Never commit or share passwords.

The Step 18 `cloudflare.config.ts` now has four Hyperdrive ID slots (two per remote environment). Development uses local JSON bindings for both logical tenant tiers and has no remote Hyperdrive IDs. `deploy:dev` starts `cf dev`; only staging and production have remote deploy scripts.

The six previously provisioned Neon branches remain untouched. The development branches are currently unused by this configuration; they can be considered for cleanup separately after the Step 18 setup is validated. No earlier step's resources are changed.

## Cloudflare asynchronous resources

Each environment has its own four Queues (order imports, order-import DLQ, business events, business-events DLQ), its own D1 auth database and its own KV company-settings namespace. Durable Object namespaces and Workflow bindings are namespaced by the environment-specific Worker.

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
