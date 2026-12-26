# Step 18 deployment notes

Live MCP URL: pending production deployment.

## Environment and resource map

Cloudflare account: the connected second account.
Neon project: `learn-mcp-step-18` (`wild-surf-63041156`), Singapore (`aws-ap-southeast-1`).

| Environment | Worker | Auth D1 | Company-settings KV | Neon shared branch | Neon enterprise branch |
|---|---|---|---|---|---|
| Development | `learn-mcp-step-18-dev` | `learn-mcp-step-18-auth-dev` (`9e935b59-e883-4565-afba-bbcd11b44b3a`) | `learn-mcp-step-18-company-settings-dev` (`7841a9bca687457b9bd14faf0af246d8`) | `step-18-dev` (`br-lively-star-bijq0ccc`) | `step-18-dev-enterprise` (`br-round-mud-bigld6i4`) |
| Staging | `learn-mcp-step-18-staging` | `learn-mcp-step-18-auth-staging` (`9f1ce244-3d01-4fad-9d89-f0b9b9aac354`) | `learn-mcp-step-18-company-settings-staging` (`7d5ac88a5ea541dcbea4dedf1be7a913`) | `step-18-staging` (`br-still-boat-bizcq2vw`) | `step-18-staging-enterprise` (`br-young-recipe-bicdyujt`) |
| Production | `learn-mcp-step-18` | `learn-mcp-step-18-auth` (`021bcbfc-cc42-4bbb-8ba8-3681181b07eb`) | `learn-mcp-step-18-company-settings` (`f73218680bf040d3aca109cc301bb6ce`) | `main` (`br-lingering-smoke-bi7krovr`) | `step-18-production-enterprise` (`br-long-dream-biljimbc`) |

## Six verified Neon-to-Hyperdrive connection targets

All six targets were verified by connecting to the branch with the designated least-privilege role and running `SELECT current_database(), current_user`. Every database is named `neondb`; the endpoint hosts below are the exact Neon compute hosts.

| Hyperdrive config name | Environment / tier | Neon branch | Endpoint host | Database | Role |
|---|---|---|---|---|---|
| `learn-mcp-step-18-dev-shared` | Development / shared | `step-18-dev` | `ep-wild-boat-biko9l7y.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-dev-enterprise` | Development / enterprise | `step-18-dev-enterprise` | `ep-holy-cloud-bi0gf0aw.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |
| `learn-mcp-step-18-staging-shared` | Staging / shared | `step-18-staging` | `ep-ancient-feather-bif2yn3l.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-staging-enterprise` | Staging / enterprise | `step-18-staging-enterprise` | `ep-autumn-dust-bidj3m67.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |
| `learn-mcp-step-18-production-shared` | Production / shared | `main` | `ep-super-water-bid0xc77.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_connector` |
| `learn-mcp-step-18-production-enterprise` | Production / enterprise | `step-18-production-enterprise` | `ep-cold-shadow-biia1h4z.c-5.ap-southeast-1.aws.neon.tech` | `neondb` | `mcp_enterprise_connector` |

For every Hyperdrive config: PostgreSQL, port `5432`, TLS/SSL required, caching disabled, origin connection limit `10`. Use the password for the named role on that exact Neon branch. Do not reuse a role password from another branch.

The Step 18 `cloudflare.config.ts` already maps the six Hyperdrive bindings by environment and tier. Its six ID slots are intentionally placeholders until the corresponding Hyperdrive configurations are created; then replace those six IDs and deploy each mode.

## Cloudflare asynchronous resources

Each environment has its own four Queues (order imports, order-import DLQ, business events, business-events DLQ), its own D1 auth database and its own KV company-settings namespace. Durable Object namespaces and Workflow bindings are namespaced by the environment-specific Worker.

## Verification and release

- Step 17 source baseline: `a129cf153199a4e5ec5521300099e2ccb89ef4c0`.
- All six Neon branch endpoints are active in Singapore.
- All six branch/database/role combinations passed a live SQL identity check.
- Run the Step 17 test suite and security/eval checks against staging before production.
- Production smoke test: `https://learn-mcp-step-18.yolkova.workers.dev/mcp`.
- Record cross-client checks, release and rollback evidence here after deployment.

## Reflection

- What I learned:
- What was hard and how I got past it:
- What I will learn next:
