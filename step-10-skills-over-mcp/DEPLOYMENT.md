# Step 09 deployment record

## Target
- Worker: `learn-mcp-step-09`
- MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp
- Git branch: `step-09-generative-ui-mcp-apps`
- Build root: `step-09-generative-ui-mcp-apps`
- Initial Cloudflare deployment build: `ce9905c4-5278-4e1a-a9dc-53a687dc8709` — success (2026-12-06)
- Latest Cloudflare deployment build: `0e8b37f1-4694-4ca0-bba4-ce79dea6a9e0` — success (2026-12-06)
- Latest deployed Worker version: `94d12864-03b1-46ae-9c5d-4e508005e0e6`
- Validation: React bundle + static widget checks, TypeScript and **67/67 tests across 9 files** passed.
- Build/deploy command: `npm run deploy`.

## Isolated resources
- D1 auth database: `learn-mcp-step-09-auth` (`a5a44011-d276-49ba-9278-1a08d7ff49ec`)
- KV namespace: `learn-mcp-step-09-company-settings` (`75e95eb948a340a08581fb17ede3ecb0`)
- Neon project: `snowy-thunder-02226153`
- Neon branch: `step-09` (`br-sweet-night-bi955ep4`), cloned from the Step 08 shared branch.
- Neon application role: `mcp_step09`; RLS is enabled and the role does not have BYPASSRLS.
- Neon databases: `neondb` and `step09_enterprise`.
- Hyperdrive shared config: `2291301b112b4a17901ebf03264feaa0`.
- Hyperdrive enterprise config: `03453922bb9a463380933459f139aeda`.
- Worker secrets `BETTER_AUTH_SECRET` and `MIGRATION_SECRET` were provisioned directly in Cloudflare; secret values are not stored in GitHub.

The Step 09 role was tested in both databases with tenant context `demo-stockroom`; the sample tenant's 53 orders were visible and cross-tenant query results were zero. The automated suite also passed the tenant isolation and resolution tests. A separate `Stockroom Demo Company` tenant was provisioned for authenticated client testing, with the user's account as its admin and a copy of the sample sales data. The personal company remained unchanged.

## Current deployment state
The Worker is deployed at the endpoint above. The initial live OAuth discovery issue was fixed by applying the Better Auth D1 schema before normal auth traffic and routing `/oauth2/*` requests to Better Auth. The updated deployment completed successfully. Worker secrets remain Cloudflare-only and are not committed.

## Build and smoke checks
- [x] Cloudflare Workers validation build succeeds.
- [x] TypeScript, static widget checks and 67 automated tests pass.
- [x] Dedicated D1, KV, Neon and Hyperdrive resources provisioned for Step 09.
- [x] Worker deployed; successful deployment and version verified.
- [x] Claude OAuth connection and authenticated tools verified with the selected demo tenant.
- [x] ChatGPT custom MCP connection/widget rendering evidenced by the committed screenshots.
- [x] Claude OrdersTable, SalesChart and OrderForm render checks passed.
- [ ] `create_order` write callback not exercised; no order was submitted.

## Client evidence
- `claude.png` and `chatgpt.png`: primary client screenshots.
- Additional numbered screenshots preserve the other widget/client views.
- Screenshots are committed in this folder; review them for private information before public submission.
