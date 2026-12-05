# Step 07 implementation notes

Live MCP URL: https://learn-mcp-step-07.ipatel-me.workers.dev/mcp

## Source and deployment

- Fork: https://github.com/IIPatel/learn-mcp
- Implementation branch: step-07-multi-tenancy
- Worker: learn-mcp-step-07 (Cloudflare Worker ID 472799f22c134dacbf135f75a6c228db)
- Latest verified deployment at time of this note: version 510dfbe1-f56b-4fc8-bfe7-3d686ba806da
- Cloudflare Workers Builds trigger: 4ade5ea9-c5e0-468d-9885-096396f22955
- GitHub Actions verification run: 47538140960 (50/50 tests passed; live endpoint smoke passed)

## Provisioned resources

| Resource | Name / ID | State |
|---|---|---|
| D1 | learn-mcp-step-07-auth / 2ebddaa5-14ef-443c-9996-ac61675d86ff | Created; Better Auth tables copied as schema only; tenant_config initialized |
| KV | learn-mcp-step-07-company-settings / 155b59b9231b44a9a35f87dc60278306 | Created; company settings cached with org-prefixed keys |
| Shared Neon | Step 06 branch / br-long-wind-bird7bv0 | Existing shared database with RLS |
| Enterprise Neon | step-07-enterprise / br-lucky-violet-bivlgjgx | Created from Step 06; company_settings migration applied |
| Shared Hyperdrive | Step 06 config / 39ab68bf18d24f0e9da63df3146fa13b | Reused by Step 07 shared binding; not an independent Hyperdrive config |
| Enterprise Hyperdrive | — | Not provisioned; enterprise routing is implemented but unavailable until this binding is created |
| GitHub repo connection | 4bd19541-4b24-46fd-99e1-7e6c825b76c5 | Connected to IIPatel/learn-mcp |
| Build identity | learn-mcp-step-06 build token | Reused for Worker Builds; no new token created |

## Implemented

- Tenant context comes from the verified OAuth organization claim; D1 membership and current role are re-read on every MCP request.
- D1 tenant_config stores tier and a fixed database binding name; unknown binding values are rejected in favor of the tier's fixed binding.
- Shared/enterprise routing is centralized before MCP server creation; enterprise requests return 503 until HYPERDRIVE_ENTERPRISE is provisioned.
- Company listing, settings read/update, admin-only invitation/removal and company closure tools are implemented. Invitations are manual; no email is sent. Closure removes the D1 organization and memberships; Neon business records remain retained for a separate retention/purge process.
- Settings are stored in Postgres under forced RLS and cached in KV under org:<orgId>:settings; updates invalidate the cache.
- Tenant-scoped KV key, Durable Object name and TenantEnvelope helpers are included.
- Postgres company_settings RLS migration was applied to shared and enterprise branches. Cross-tenant read/write regression was run on both branches as mcp_connector; tenant B could not access tenant A's test row. Temporary test rows were cleaned up.
- D1 schema was copied from Step 06 as schema only, not user records; tenant_config was added independently.

## Verification

- npm run typecheck: passed in CI.
- npm test: 50/50 tests passed in GitHub Actions.
- Live smoke: passed against /mcp. Verified protected-resource metadata, OAuth authorization-server metadata, OpenID discovery, dynamic client registration/CIMD advertisement, sign-in page, and that unauthenticated MCP initialize receives HTTP 401 with a resource-metadata challenge.
- Production secrets BETTER_AUTH_SECRET and MIGRATION_SECRET are configured as Cloudflare Worker secrets and are not committed.

## Remaining gates before calling Step 07 fully complete

1. Create a separate Step 07 shared Hyperdrive config instead of reusing the Step 06 config.
2. Create HYPERDRIVE_ENTERPRISE for the new Neon branch and bind it to the Worker; then assign an enterprise test organization in D1 and test routing end-to-end.
3. Expand the cross-tenant suite to cover guessed order IDs, resources/prompts, KV, missing WHERE clauses, switching to an unowned company and post-removal access. The current suite covers helper/resolver behavior plus live Postgres RLS checks, not every item in the bootcamp matrix.
4. Per-company SSO remains optional and deferred.
5. Test the connector flow in Claude and ChatGPT with two real companies and capture the requested screenshots before submission.

## Reflection

What I learned: tenant identity must come from the verified token and membership must be checked again on every request.
What was hard: wiring the build system and proving the new tenant boundary without copying production identity data.
What I will learn next: per-tenant Hyperdrive provisioning and a complete adversarial isolation test matrix.
