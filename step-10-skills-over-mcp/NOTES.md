Live MCP URL: https://learn-mcp-step-10.ipatel-me.workers.dev/mcp

# Step 10 — Skills over MCP

## What is built
- Started from the Step 09 implementation in this isolated folder and retained the authenticated, company-scoped sales tools.
- Added the shared `monthly-sales-review` skill. It guides the model to use `get_sales_summary`, `list_orders` and company settings for an evidence-based review.
- Added a dynamically generated `company-playbook` skill for the authenticated company. It includes sales target, product terms and sign-off steps.
- Added admin-only `update_company_playbook`; it accepts bounded fields and stores them as data, never as model instructions.
- The Skills extension uses the official TypeScript SDK v2.4.0 implementation. Company-specific skill lists, manifests and reads use `cacheScope: "private"` and `ttlMs: 0`.
- The playbook manifest is regenerated from current database settings, so the SKILL.md digest changes after an update and clients can request approval again.

## Isolation and deployment
- Git branch: `step-10-skills-over-mcp`.
- Neon branch: `step-10`, cloned from Step 09.
- Step 10 has its own D1 auth database and KV namespace.
- Created database-scoped Step 10 application roles for shared and enterprise databases.
- Added the `company_playbook` table with forced row-level security in both databases.
- Tested the new RLS policy as each application role: a tenant-A context returned only tenant A's row. Temporary test rows were removed.
- Worker deployed successfully to Cloudflare at `https://learn-mcp-step-10.ipatel-me.workers.dev`; its `workers.dev` subdomain is enabled.
- Both isolated Hyperdrive configurations are bound in `wrangler.jsonc`; their caching is disabled.
- `BETTER_AUTH_SECRET` and `MIGRATION_SECRET` were generated securely and stored as Cloudflare Worker secrets. Secret values are not in Git.
- Build passed TypeScript compilation, widget checks, and 70 unit tests across 10 test files. Deployment completed successfully.

## Validation still required
- [x] Run TypeScript, widget checks and the full unit suite: 70 tests passed across 10 files.
- [x] Create and bind the two Step 10 Hyperdrive configs.
- [x] Provision Step 10 Worker secrets and deploy.
- [ ] Verify OAuth and the live `/mcp` endpoint.
- [ ] Test `skills/list`, `skills/get` and `resources/read` as users from two companies.
- [ ] Verify a member cannot call `update_company_playbook`.
- [ ] Capture the required Claude and ChatGPT screenshots.
- [ ] Record the required project defence (up to five minutes). Video evidence is intentionally deferred for now, as with earlier steps.

## Reflection
- What I learned: [Add your own reflection.]
- What was hard and how I got past it: [Add your own reflection.]
- What I will learn next on my own: [Add your own reflection.]
