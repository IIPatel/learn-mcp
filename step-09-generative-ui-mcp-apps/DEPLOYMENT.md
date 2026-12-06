# Step 09 deployment record

## Target
- Worker: `learn-mcp-step-09`
- MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp
- Git branch: `step-09-generative-ui-mcp-apps`
- Build root: `step-09-generative-ui-mcp-apps`
- Initial Cloudflare deployment build: `ce9905c4-5278-4e1a-a9dc-53a687dc8709` — success (2026-12-06)
- Latest Cloudflare deployment build: `772e431b-cc8e-4af2-9d57-4699e47d4a3b` — **success** (2026-12-06)
- Latest deployed Worker version: `02ec0d12-4336-420d-8d0c-de173fc490fe`
- Validation: React bundle + static widget checks, TypeScript and **67/67 tests across 9 files** passed.
- Build deploy command: `npm run deploy`.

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
- The Worker has its own Better Auth and migration secret bindings. Secrets are not committed.

The Step 09 role was tested in both databases with tenant context `demo-stockroom`; the sample tenant's 53 orders were visible and cross-tenant query results were zero. The automated suite also passed the tenant isolation and resolution tests.

## Current deployment state
The Worker was deployed successfully from branch `step-09-generative-ui-mcp-apps` to https://learn-mcp-step-09.ipatel-me.workers.dev. The first live attempt exposed that the new D1 database had no Better Auth tables. The Worker now lazily applies the Better Auth and tenant schema once per isolate before serving OAuth discovery or other routes (the internal migration route remains protected). The follow-up build deployed successfully. The public endpoint still needs a real Claude/ChatGPT connection retry; do not mark OAuth, authenticated MCP tools/resources, or order writes as client-verified until that succeeds.

## Build and smoke checks
- [x] Cloudflare Workers validation build succeeds.
- [x] TypeScript, static widget checks and 67 automated tests pass.
- [x] Create two Hyperdrive configs in Cloudflare for the Neon branch databases and update the IDs in `wrangler.jsonc`.
- [x] Worker deployed; version and successful deployment logs verified.
- [ ] `GET /mcp` unauthenticated request returns the expected OAuth protected-resource challenge.
- [ ] Authenticated MCP tool listing includes the three app-facing tools and app-only callback.
- [ ] `resources/read` serves each self-contained HTML resource with MIME type `text/html;profile=mcp-app`.
- [ ] Orders, sales and order creation work for the authenticated company.

## Client evidence
- [ ] `claude.png`: actual widget rendered in Claude.
- [ ] `chatgpt.png`: same widget rendered in ChatGPT custom MCP server.
- [ ] Screenshots are cropped to exclude private information.
