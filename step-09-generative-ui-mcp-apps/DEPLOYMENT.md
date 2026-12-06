# Step 09 deployment record

## Target
- Worker: `learn-mcp-step-09`
- MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp
- Git branch: `step-09-generative-ui-mcp-apps`
- Build root: `step-09-generative-ui-mcp-apps`
- Cloudflare validation build: `1e0358eb-377c-4060-a9ed-2c9911c74f27` — success
- Validation: React bundle + static widget checks, TypeScript and **67/67 tests across 9 files** passed.
- Validation deploy command is intentionally a no-op until Hyperdrive credentials are approved and provisioned. Final deploy command: `npm run deploy`.

## Isolated resources
- D1 auth database: `learn-mcp-step-09-auth` (`a5a44011-d276-49ba-9278-1a08d7ff49ec`)
- KV namespace: `learn-mcp-step-09-company-settings` (`75e95eb948a340a08581fb17ede3ecb0`)
- Neon project: `snowy-thunder-02226153`
- Neon branch: `step-09` (`br-sweet-night-bi955ep4`), cloned from the Step 08 shared branch.
- Neon application role: `mcp_step09`; RLS is enabled and the role does not have BYPASSRLS.
- Neon databases: `neondb` and `step09_enterprise`.
- Hyperdrive configs: pending creation for the two Neon databases. The Wrangler IDs remain placeholders until the connection credentials are approved and sent to Cloudflare.
- The Worker has its own Better Auth and migration secret bindings. Secrets are not committed.

The Step 09 role was tested in both databases with tenant context `demo-stockroom`; the sample tenant's 53 orders were visible and cross-tenant query results were zero. The automated suite also passed the tenant isolation and resolution tests.

## Current deployment state
The `learn-mcp-step-09` Worker script and Workers Builds configuration exist, but the script currently returns HTTP 503 while Hyperdrive setup is pending. Do not treat the MCP endpoint as live yet.

## Build and smoke checks
- [x] Cloudflare Workers validation build succeeds.
- [x] TypeScript, static widget checks and 67 automated tests pass.
- [ ] Two Step 09 Hyperdrive configs created and bound.
- [ ] Worker deployed; version and logs verified.
- [ ] `GET /mcp` unauthenticated request returns the expected OAuth protected-resource challenge.
- [ ] Authenticated MCP tool listing includes the three app-facing tools and app-only callback.
- [ ] `resources/read` serves each self-contained HTML resource with MIME type `text/html;profile=mcp-app`.
- [ ] Orders, sales and order creation work for the authenticated company.

## Client evidence
- [ ] `claude.png`: actual widget rendered in Claude.
- [ ] `chatgpt.png`: same widget rendered in ChatGPT custom MCP server.
- [ ] Screenshots are cropped to exclude private information.
