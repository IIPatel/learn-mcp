# Step 10 deployment record

## Deployed Worker
- Worker: `learn-mcp-step-10`
- MCP endpoint: https://learn-mcp-step-10.ipatel-me.workers.dev/mcp
- Git branch: `step-10-skills-over-mcp`
- Build root: `step-10-skills-over-mcp`
- Cloudflare Build ID: `1214e8f3-01aa-4d74-a567-029b10a6fa6b`
- Worker version: `52f11712-ee80-4446-97fd-39b5e051c4cc`
- Deployment result: successful; build and deploy command completed.

## Isolated resources
- Cloudflare D1 auth database: `learn-mcp-step-10-auth` (`4d133bf5-634e-49d2-b67e-d43f96bb4f0e`), APAC.
- Cloudflare KV namespace: `learn-mcp-step-10-company-settings` (`3abb0d5c600f4b2c8c814ea01983b95c`).
- Neon project: `snowy-thunder-02226153`.
- Neon branch: `step-10` (`br-mute-surf-bidr9gxa`), cloned from Step 09.
- Neon application roles: `mcp_step10_shared` and `mcp_step10_enterprise`; neither role is superuser, BYPASSRLS, CREATEROLE or CREATEDB.
- Hyperdrive shared: `learn-mcp-step-10-shared` (`9c195db1eb1b4c97a27d16cc48c07603`).
- Hyperdrive enterprise: `learn-mcp-step-10-enterprise` (`c2c0d9870bbc42ab97cb8b98afd0ef19`).
- Hyperdrive caching is disabled for both configs.
- Worker secrets provisioned in Cloudflare: `BETTER_AUTH_SECRET` and `MIGRATION_SECRET`. Values are not stored in Git.

## Database changes and isolation
- Added `company_playbook` to both databases with forced row-level security.
- Tenant policy binds rows to transaction-local `app.tenant_id`.
- RLS probe as each Step 10 application role returned only the matching tenant's fixture row; test fixtures were deleted after verification.

## Build validation
- Cloudflare build completed successfully.
- TypeScript compilation passed.
- Widget checks passed.
- Unit tests: 70 passed across 10 test files.
- Build used the Step 10 branch and root directory; Step 09 and `main` were not modified.

## Remaining live acceptance checks
- [ ] Complete an OAuth sign-in from a fresh browser session.
- [ ] Verify `skills/list`, `skills/get` and `resources/read` through a real MCP client.
- [ ] Verify a member cannot call `update_company_playbook`.
- [ ] Verify two real companies receive different playbook content and manifest digests.
- [ ] Capture the required Claude and ChatGPT screenshots.
- [ ] Record the required project defence (up to five minutes). Video evidence is intentionally deferred for now, as with earlier steps.
