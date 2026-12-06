# Step 10 deployment record

## Target
- Worker: `learn-mcp-step-10`
- MCP endpoint: https://learn-mcp-step-10.ipatel-me.workers.dev/mcp
- Git branch: `step-10-skills-over-mcp`
- Build root: `step-10-skills-over-mcp`
- Status: implementation in progress; deployment pending Hyperdrive configuration and build.

## Isolated resources
- Cloudflare D1 auth database: `learn-mcp-step-10-auth` (`4d133bf5-634e-49d2-b67e-d43f96bb4f0e`), APAC.
- Cloudflare KV namespace: `learn-mcp-step-10-company-settings` (`3abb0d5c600f4b2c8c814ea01983b95c`).
- Neon project: `snowy-thunder-02226153`.
- Neon branch: `step-10` (`br-mute-surf-bidr9gxa`), cloned from Step 09.
- Neon application roles: `mcp_step10_shared` and `mcp_step10_enterprise`, both created with database-scoped read/write privileges (not admin).
- Neon databases: `neondb` and `step09_enterprise`.
- Hyperdrive: two isolated Step 10 configurations still need to be created from the Step 10 branch's role credentials; their IDs are intentionally not fabricated.

## Database changes
- Added `company_playbook` to both databases with forced row-level security.
- Tenant policy binds rows to transaction-local `app.tenant_id`.
- RLS probe as each Step 10 application role returned only the matching tenant's fixture row; test fixtures were deleted after verification.

## Remaining deployment work
- Create Hyperdrive configurations for `mcp_step10_shared` on `neondb` and `mcp_step10_enterprise` on `step09_enterprise`; set their IDs in `wrangler.jsonc`.
- Apply the Step 10 D1 Better Auth migrations by starting the Worker after deployment.
- Provision Worker secrets directly in Cloudflare; never commit their values.
- Build/deploy and test `/mcp`, OAuth, `skills/list`, `skills/get`, `resources/read`, and cross-tenant behaviour.
