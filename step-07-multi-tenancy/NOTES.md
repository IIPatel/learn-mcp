# Step 07 implementation notes

Live MCP URL: https://learn-mcp-step-07.ipatel-me.workers.dev/mcp

## Source and deployment

- Fork: https://github.com/IIPatel/learn-mcp
- Implementation branch: step-07-multi-tenancy
- Worker: learn-mcp-step-07 (Cloudflare Worker ID 472799f22c134dacbf135f75a6c228db)
- Latest deployment version verified from Cloudflare Workers Builds: b49bfed4-c5c7-4ff1-9af2-156cc282e43f
- GitHub Actions run: 47539003540 (typecheck passed, 56/56 tests passed, live endpoint smoke passed)
- Build log confirms both HYPERDRIVE_SHARED and HYPERDRIVE_ENTERPRISE are attached to the deployed Worker.

## Independent resources provisioned

| Resource | Name / ID | State |
|---|---|---|
| D1 | learn-mcp-step-07-auth / 2ebddaa5-14ef-443c-9996-ac61675d86ff | Independent; Better Auth schema copied from Step 06 only; tenant_config added |
| KV | learn-mcp-step-07-company-settings / 155b59b9231b44a9a35f87dc60278306 | Independent company-settings namespace |
| Shared Neon | step-07-shared / br-red-art-birbuisc | New branch from Step 06 baseline; company_settings RLS migration applied |
| Enterprise Neon | step-07-enterprise / br-lucky-violet-bivlgjgx | Separate branch; company_settings RLS migration applied |
| Shared database role | mcp_step07 on br-red-art-birbuisc | Dedicated least-privilege login; not superuser and no BYPASSRLS |
| Enterprise database role | mcp_step07 on br-lucky-violet-bivlgjgx | Dedicated least-privilege login; not superuser and no BYPASSRLS |
| Shared Hyperdrive | learn-mcp-step-07-shared / c54915a382fb424ca07dcfb65f8658d8 | Independent config; bound as HYPERDRIVE_SHARED |
| Enterprise Hyperdrive | learn-mcp-step-07-enterprise / 3c544a405b27422087883998787983e7 | Independent config; bound as HYPERDRIVE_ENTERPRISE |
| Worker Build | Cloudflare Workers Builds | Connected to IIPatel/learn-mcp; successful deployment |
| Production secrets | BETTER_AUTH_SECRET, MIGRATION_SECRET | Configured as Worker secrets; values not stored in repo |

## Implemented

- Tenant context comes from the verified OAuth organization claim; D1 membership and current role are re-read on every MCP request.
- D1 tenant_config stores tier and a fixed database binding name. Unknown binding values cannot select arbitrary resources.
- Shared/enterprise routing is centralized before MCP server creation; the two separate Hyperdrive configs are bound to the Worker.
- Company listing, settings read/update, admin-only invitation/removal and company closure tools are implemented. Invitations are manual; no email is sent. Closure removes invitations, memberships, routing metadata and the organization; Neon business records remain retained for the configured retention/purge process.
- Settings are stored in Postgres under forced RLS and cached in KV under org:<orgId>:settings; updates invalidate the cache.
- Tenant-scoped KV key, Durable Object name and TenantEnvelope helpers are included.
- D1 schema was copied from Step 06 as schema only, not user records.
- SSO linking is deferred pending customer-owned OIDC metadata, verified domains and onboarding.

## Isolation verification

- RLS was enabled and forced on company_settings on both new Step 07 Neon branches.
- Tests used the dedicated mcp_step07 login, verified non-superuser and without BYPASSRLS.
- Tenant A's test row was inserted; tenant B's query with no tenant WHERE clause returned zero rows on both branches.
- Tenant B's attempted write to tenant A's org_id was rejected on both branches.
- Test rows were cleaned up in the same transaction.
- Automated resolver tests cover current membership/role, removed members, verified claim namespace, shared versus enterprise binding selection and rejection of untrusted binding names.

## Verification

- Latest CI run 47539003540: npm ci, npm run typecheck, npm test, and live MCP smoke all passed.
- Test suite: 56/56 passed.
- Live smoke checks protected-resource metadata, OAuth authorization-server metadata, OpenID discovery, dynamic client registration/CIMD advertisement, sign-in page, and unauthenticated MCP initialize returning HTTP 401 with a resource-metadata challenge.
- Cloudflare deployment log confirms both Step 07 Hyperdrive bindings, the Step 07 D1 database and Step 07 KV namespace are attached to the live Worker.

## Remaining hardening before a production multi-customer launch

1. Run the full adversarial bootcamp matrix against two actual organizations: guessed order IDs, resources/prompts, KV, company switching, post-removal access and company closure. Current tests and RLS probes establish the database boundary but are not a substitute for the complete end-to-end matrix.
2. Exercise both shared and enterprise OAuth tenants through the real connector flow; do not assign customer organizations to enterprise until the organization onboarding/admin path has been exercised.
3. Per-company SSO and automated invitation email remain deferred.
4. Capture the required connector screenshots and submission evidence after the two-organization test.

## Reflection

What I learned: tenant identity must come from the verified token and membership must be checked again on every request.
What was hard: wiring independent database resources and proving the RLS boundary with a least-privilege database role.
What I will learn next: full adversarial multi-tenant integration testing and tenant onboarding operations.
