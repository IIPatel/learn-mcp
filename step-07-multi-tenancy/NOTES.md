# Step 07 implementation notes

## Source baseline

- Fork: https://github.com/IIPatel/learn-mcp
- Implementation branch: step-07-multi-tenancy
- Step 06 baseline commit at branch creation: e04123036ae45c7acf68e4e2271d13bfbca29425
- Step 07 copies the Step 06 application, tests, scripts, package manifest and lockfile before adding tenant routing.

## Provisioned resources

| Resource | Name / ID | State |
|---|---|---|
| Worker target | learn-mcp-step-07 | Not deployed |
| D1 | learn-mcp-step-07-auth / 2ebddaa5-14ef-443c-9996-ac61675d86ff | Created; tenant_config table initialized; Better Auth schema waits for /__internal/migrate |
| KV | learn-mcp-step-07-company-settings / 155b59b9231b44a9a35f87dc60278306 | Created |
| Shared Neon branch | step-06 / br-long-wind-bird7bv0 | Existing shared/RLS data source |
| Enterprise Neon branch | step-07-enterprise / br-lucky-violet-bivlgjgx | Created from Step 06 branch; dedicated branch schema inherited |
| Shared Hyperdrive | learn-mcp-step-06-production / 39ab68bf18d24f0e9da63df3146fa13b | Reused for initial shared-tier wiring; a separate Step 07 Hyperdrive config is still pending |
| Enterprise Hyperdrive | — | Not provisioned; needs a credential-bearing create request |
| GitHub repository connection | 4bd19541-4b24-46fd-99e1-7e6c825b76c5 | Created for IIPatel/learn-mcp |

## Implemented in source

- Verified OAuth organization claim plus current D1 membership/role lookup on every MCP request.
- Shared/enterprise routing metadata, with shared as the safe default.
- Tenant-prefixed KV key, Durable Object name and TenantEnvelope helpers.
- Company listing and settings tools; settings are stored in Postgres with forced RLS and cached in KV.
- Admin-only member invitation and immediate member removal. Invitations are manual; no email is sent.
- Same company_settings RLS migration applied to the shared Step 06 branch and the new enterprise branch.
- Cross-tenant read check executed on both branches using mcp_connector: after setting tenant A then tenant B, tenant B saw zero tenant-A settings rows. Temporary test rows were removed.

## Verification and remaining deployment gates

- GitHub Actions workflow runs npm ci, npm run typecheck, and npm test.
- The first CI run passed typecheck but failed test startup because the Hyperdrive local emulator string was missing. A localConnectionString was added.
- The next run failed because the chosen compatibility date was one day newer than the runner's bundled workerd. The date was pinned to 2026-12-04; a subsequent CI run is pending.
- Cloudflare repository connection is available, but the account's Workers Builds API still needs a valid Cloudflare build token to create the build/deploy pipeline.
- The connector could not create a new Hyperdrive config with the Neon connection credentials; the credential-bearing request was blocked. Do not expose or commit Neon connection strings.
- Consequently the Step 07 Worker has not been deployed and /mcp has not been live-tested. Do not mark this step as complete until a separate Step 07 shared Hyperdrive, enterprise Hyperdrive, build/deploy credential, Better Auth migration and live endpoint smoke test are verified.
