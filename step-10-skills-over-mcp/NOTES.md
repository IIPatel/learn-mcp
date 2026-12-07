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

## Validation and client support

### Verified
- [x] OAuth sign-in and the live `/mcp` endpoint work. Claude.ai connected successfully; the browser MCP tester also reports the endpoint as connected and discovers the server's ordinary tools, resources and Skills resource template.
- [x] Ordinary MCP functionality remains available in Claude.ai Free. The authenticated session exposes the normal tools and resources; the company playbook can also be read through the existing `get_company_playbook` tool.
- [x] Automated Skills source tests pass. `test/skills.test.ts` checks that the shared review skill and company-specific playbook are listed, that `get` and `read` return each source's own company values rather than the other company's values, and that changing company settings changes the skill manifest.
- [x] Automated tenant-isolation tests pass. `test/tenancy/cross-tenant.test.ts` checks verified-claim tenant resolution, rejection of an unapproved company selection, per-company token binding, membership removal, role demotion, and tenant-specific cache/object keys.
- [x] Full automated validation previously passed: TypeScript compilation, widget checks, and 70 unit tests across 10 files.

### Skills-over-MCP live protocol limitation
- Claude.ai account used for this test: Free plan. OAuth connection and ordinary MCP tools work, but this account did not expose or load the Skills-over-MCP extension. Anthropic's November 24, 2026 public-beta announcement lists Pro, Max and Ultra as enabled by default, Team when enabled by an admin, and Enterprise as coming soon; Free is not listed as an eligible plan. This is a client-plan limitation observed in this test, not evidence that the Worker implementation is broken.
- A browser-based MCP tester discovered the `io.modelcontextprotocol/skills` extension resource template (`skill://{+path}`), but its resource request failed with: `Saved resource card migration required: parameters "+path" are not present in the saved URI template.` The same failure occurred in a fresh tester session with the correct path value. This is recorded as a tester/resource-template UI limitation; it does not verify or disprove successful `skills/list`, `skills/get` or `resources/read` protocol calls.
- The source-level automated tests exercise the tenant-aware skill source functions, not the live JSON-RPC extension methods. Therefore live protocol calls to `skills/list`, `skills/get` and `resources/read`, including a two-company live-client test, remain unverified. No claim of live protocol verification is made.
- ChatGPT custom-MCP Skills support was not tested in this run. The Step 10 instructions describe ChatGPT support as partial; this implementation's Skills delivery in ChatGPT remains unverified.
- No extra tester infrastructure was deployed. The Step 10 Worker, Neon database, company settings and existing deployment were left unchanged during protocol troubleshooting.

### Remaining submission items
- [ ] Capture `claude.png` and `chatgpt.png` as required by the course. Where Skills-over-MCP is unavailable in a client, include the course-permitted client-support limitation evidence rather than claiming the skill loaded.
- [ ] Record the required project defence (up to five minutes) and add its link. Video evidence remains deferred for now.
- [ ] Complete the three reflection lines below in your own words.
- [ ] Tag `step-10-done` and push it after the submission items are ready.

## Reflection
- What I learned: [Add your own reflection.]
- What was hard and how I got past it: [Add your own reflection.]
- What I will learn next on my own: [Add your own reflection.]
