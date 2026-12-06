Live MCP URL: https://learn-mcp-step-07.ipatel-me.workers.dev/mcp

# Step 07 implementation notes

## Source and deployment

- Fork: https://github.com/IIPatel/learn-mcp
- Implementation branch: step-07-multi-tenancy
- Worker: learn-mcp-step-07
- Active Cloudflare Worker version: 49ce4bcf-a973-4007-a306-645cd2854e49 (100% of traffic)
- Latest verified GitHub Actions run before this documentation update: 47635918972 — success.
- CI checks: npm ci, typecheck, 64/64 Vitest tests, npm run test:security, and live MCP endpoint smoke all passed.
- Live smoke verified OAuth discovery metadata and the protected unauthenticated /mcp response.
- Active Worker version has the Step 07 D1, KV, shared Hyperdrive and enterprise Hyperdrive bindings attached. BETTER_AUTH_SECRET and MIGRATION_SECRET are configured as Worker secrets; their values are not in Git.

## Independent resources

| Resource | Name / ID | State |
|---|---|---|
| D1 | learn-mcp-step-07-auth / 2ebddaa5-14ef-443c-9996-ac61675d86ff | Independent; Better Auth schema only; tenant_config added |
| KV | learn-mcp-step-07-company-settings / 155b59b9231b44a9a35f87dc60278306 | Independent company-settings namespace |
| Shared Neon | step-07-shared / br-red-art-birbuisc | Separate Step 07 branch |
| Enterprise Neon | step-07-enterprise / br-lucky-violet-bivlgjgx | Separate Step 07 branch |
| Shared Hyperdrive | learn-mcp-step-07-shared / c54915a382fb424ca07dcfb65f8658d8 | Bound as HYPERDRIVE_SHARED |
| Enterprise Hyperdrive | learn-mcp-step-07-enterprise / 3c544a405b27422087883998787983e7 | Bound as HYPERDRIVE_ENTERPRISE |
| Database role | mcp_step07 on both branches | Non-superuser and no BYPASSRLS |

## What is implemented

- Tenant context is derived from the verified OAuth organization claim. Current D1 membership and role are checked on every MCP request.
- Tenant routing selects only the fixed shared or enterprise Hyperdrive binding.
- Company tools include listing companies, reading/updating settings, inviting/removing members and closing a company. Invitations are manual; no email is sent.
- Settings use Postgres RLS and tenant-scoped KV keys. KV cache entries are invalidated on updates.
- Tenant-scoped helpers are provided for KV keys, Durable Object names and the TenantEnvelope used by later background-work steps.
- SSO linking is optional in this step and remains deferred.

## Required isolation tests

- `test/tenancy/cross-tenant.test.ts` tests two tenant contexts, shared/enterprise routing, an attempted switch to a company without membership, reconnect-based selection, membership removal, role demotion, tenant-scoped KV/DO names and TenantEnvelope.
- `test/tenancy/cross-tenant.sql` was executed against BOTH Step 07 Neon branches as `mcp_step07`. Both passed for two seeded test tenants across categories, customers, products, orders, order_items and company_settings.
- The database matrix verified forced RLS and USING/WITH CHECK policies, no foreign rows when a tenant predicate is omitted, a guessed order ID from the other tenant, rejection of a cross-tenant settings write, and fail-closed behavior with no tenant context.
- The temporary guessed-order probe was deleted inside the test transaction.
- `npm run test:security` passed. It checks that tool inputs do not accept company/user IDs and that no resource or prompt handlers are registered. This server currently exposes tools only.
- These automated and database tests use seeded test fixtures; they are separate from the interactive client demonstrations below.

## Interactive client verification and screenshots

- ChatGPT was connected under two distinct company contexts: Ibrahim's Personal Company (Admin) and Abdullah's Personal Company (Admin). Each account successfully retrieved its own company settings.
- Both live company order lists were empty (zero orders); no order IDs were available, and none were invented or seeded for the client demonstration.
- A request made while authenticated as Abdullah's Personal Company for Ibrahim's company settings and orders was refused. The server did not switch tenants.
- The Claude connector demonstration and its cross-company refusal are recorded in the committed Claude screenshots.
- ChatGPT and Claude evidence screenshots are committed in this folder. The screenshots show the respective client demonstrations; private information should remain cropped.

## Submission status

- [x] Step 07 implementation and supporting files pushed to the fork.
- [x] Worker deployed; live /mcp endpoint smoke passed.
- [x] Shared-tier and dedicated-tier SQL isolation matrix passed.
- [x] ChatGPT and Claude connector demonstrations captured.
- [x] Screenshots committed in this folder.
- [ ] Create and push the `step-07-done` tag.
- [ ] Submit/update the bootcamp form with the fork URL, completed step and live MCP URL.

## Reflection

What I learned: I learned to make the verified token—not model-supplied arguments—the source of tenant identity, and to re-check membership and roles on every request.

What was hard and how I got past it: The hardest part was connecting the Worker, Better Auth, D1, Hyperdrive and two Neon tiers while keeping tenant boundaries consistent; I worked through it by testing each layer and running the same RLS isolation checks against both databases.

What I will learn next independently: I will learn how to carry tenant identity safely through background jobs and build semantic search with pgvector in the next step.
