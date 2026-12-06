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
- Hyperdrive configs: not yet created. The connection credentials were requested from Neon after explicit user approval, but the Cloudflare connector rejected the credential-bearing API request at its safety layer. The Wrangler IDs remain placeholders; no credentials were transmitted.
- The Worker has its own Better Auth and migration secret bindings. Secrets are not committed.

The Step 09 role was tested in both databases with tenant context `demo-stockroom`; the sample tenant's 53 orders were visible and cross-tenant query results were zero. The automated suite also passed the tenant isolation and resolution tests.

## Current deployment state
The `learn-mcp-step-09` Workers Builds configuration exists, but its deploy command is deliberately a validation-only no-op. The live application has not been deployed and the endpoint must not be treated as live.

## Build and smoke checks
- [x] Cloudflare Workers validation build succeeds.
- [x] TypeScript, static widget checks and 67 automated tests pass.
- [ ] Create two Hyperdrive configs in Cloudflare for the Neon branch databases and update the IDs in `wrangler.jsonc`.
- [ ] Worker deployed; version and logs verified.
- [ ] `GET /mcp` unauthenticated request returns the expected OAuth protected-resource challenge.
- [ ] Authenticated MCP tool listing includes the three app-facing tools and app-only callback.
- [ ] `resources/read` serves each self-contained HTML resource with MIME type `text/html;profile=mcp-app`.
- [ ] Orders, sales and order creation work for the authenticated company.

## Client evidence
- [ ] `claude.png`: actual widget rendered in Claude.
- [ ] `chatgpt.png`: same widget rendered in ChatGPT custom MCP server.
- [ ] Screenshots are cropped to exclude private information.
