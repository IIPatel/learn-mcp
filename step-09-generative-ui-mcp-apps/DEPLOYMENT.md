# Step 09 deployment record

## Target
- Worker: `learn-mcp-step-09`
- MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp
- Git branch: `step-09-generative-ui-mcp-apps`
- Build root: `step-09-generative-ui-mcp-apps`
- Build command: `npm install --package-lock=false && npm run typecheck`
- Deploy command: `npm run deploy`

## Worker resources
The Worker has its own script and hostname. To preserve the existing Step 08 environment and avoid introducing a second unseeded identity/database topology, the initial Step 09 deployment reuses the existing Step 08 D1 auth database, company-settings KV namespace, Hyperdrive configurations and Workers AI binding. Business queries continue to run through the tenant-scoped repository and RLS. No new database migrations are introduced by Step 09.

Secrets are stored as Cloudflare Worker secret bindings and are not committed here.

## Build and smoke checks
- [ ] Cloudflare Workers Build succeeds.
- [ ] Worker version and deployment logs verified.
- [ ] `GET /mcp` unauthenticated request returns the expected OAuth protected-resource challenge.
- [ ] Authenticated MCP tool listing includes the three app-facing entry tools and app-only callback.
- [ ] `resources/read` serves the self-contained HTML resource with MIME type `text/html;profile=mcp-app`.
- [ ] Orders, sales and order creation work for the authenticated company.
- [ ] Cross-tenant tests pass.

## Client evidence
- [ ] `claude.png`: actual widget rendered in Claude.
- [ ] `chatgpt.png`: same widget rendered in ChatGPT custom MCP server.
- [ ] Screenshots are cropped to exclude private information.
