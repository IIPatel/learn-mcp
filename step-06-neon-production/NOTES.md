https://learn-mcp-step-06.ipatel-me.workers.dev/mcp

# Step 06 — Production data tools on Neon

## What I built

Step 06 extends the authenticated Step 05 MCP server with production-oriented sales data access:

- Cloudflare Hyperdrive connects the Worker to the dedicated Neon `step-06` branch. The Worker uses the `HYPERDRIVE` binding; Hyperdrive query caching is disabled.
- The Worker uses the `mcp_connector` database role for sales queries. The owner role is kept separate for migrations.
- `list_orders` supports date, customer and product filters plus cursor pagination.
- `get_sales_summary` returns bounded summaries by month, product or customer.
- `create_order` validates the customer and products, then inserts the order and its items in one transaction, copying catalog prices into order lines.
- `describe_schema` and the named `answer_business_question` tools remain available. Business questions use fixed, parameterized SQL; the client cannot submit arbitrary SQL.
- Tenant identity is resolved from verified OAuth claims and checked against current D1 organization membership. The company ID is not accepted as a tool argument.

## Tenant-isolation design and verification

Every business table carries `org_id`. Composite primary and foreign keys include `org_id`, preventing cross-company references. The five business tables (`categories`, `customers`, `products`, `orders`, and `order_items`) have both RLS and FORCE RLS enabled. Each has a `tenant_isolation` policy with matching `USING` and `WITH CHECK` expressions based on `current_setting('app.tenant_id', true)`.

The repository helper opens a transaction and sets the authenticated organization with transaction-local `set_config('app.tenant_id', ..., true)` before running each sales operation. This avoids tenant context leaking through pooled connections.

Verified against the dedicated Neon Step 06 branch using the actual `mcp_connector` role:

- The role is not superuser, has no `BYPASSRLS`, `CREATEROLE`, or `CREATEDB` privilege, and does not have `TRUNCATE` on the orders table.
- Tenant `0e55e3cc-dff0-40f2-9906-71cb35a0ebbf` saw 53 orders and zero foreign-tenant orders.
- Tenant `demo-stockroom` saw 53 orders and zero foreign-tenant orders.
- With an empty tenant context, the role saw zero orders.
- The five business tables have the expected composite keys and foreign-key constraints. No application views or non-system functions were found in the inspected database.

These are targeted live database checks, not a claim that the full bootcamp data-matrix exercise has passed.

## Deployment and client checks

- Live MCP endpoint: https://learn-mcp-step-06.ipatel-me.workers.dev/mcp
- OAuth/JWKS endpoint: https://learn-mcp-step-06.ipatel-me.workers.dev/api/auth/jwks
- Production data branch: Neon branch `step-06` (`br-long-wind-bird7bv0`), database `neondb`.
- ChatGPT: connected to the Step 06 MCP server; schema discovery returned the five sales tables, and a live `top_products` query returned product units and revenue.
- Claude: not yet evidenced in this submission.
- A live `create_order` call has not been performed as part of the read-only verification, and client screenshots have not yet been committed.

## How to run locally

1. Install dependencies with `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` and supply local-only secrets and a development-branch connector URL. Keep the owner/migration URL separate from the Worker connection.
3. Run `npm run dev` for the local Worker.
4. Run `npm test` and `npm run typecheck`.
5. Apply database migrations only with the owner/migration role. Never put real credentials in Git or bind the owner role to the Worker.

## Remaining submission checks — do these before tagging

- [x] Added a read-only RLS matrix for the two seeded demo tenants across all five business tables. It checks the connector role, ENABLE + FORCE RLS, tenant USING + WITH CHECK policies, fail-closed empty context, no TRUNCATE, and no readable unsafe views or executable SECURITY DEFINER functions.
- [x] Executed the read-only database matrix against the dedicated Neon Step 06 branch as `mcp_connector`; both seeded tenants were checked across all five business tables, with no foreign-tenant rows visible.
- [x] Planted-bug evidence on disposable Neon branch `step-06-security-mutation-test-20261205` (`br-spring-mountain-bi5jgzor`): removing the `categories` tenant predicate from `USING` caused the matrix to reject the policy; removing the `orders` tenant predicate from `WITH CHECK` also caused rejection. Restoring both policies made the baseline matrix pass again. The live Step 06 branch and Step 05 were not mutated.
- [x] Added a separate automated query-security check for tenant predicates in all ten fixed business questions, list_orders, each summary branch, and create_order; it also checks composite tenant joins and that every repository method remains inside `forTenant`. The check now includes an in-memory mutation regression that moves a route outside `forTenant` and asserts that validation rejects it.
- [x] GitHub Actions run #12 passed: 45 Vitest tests, the separate query-security regression script, Worker typecheck, and the deployed Step 06 OAuth/MCP remote smoke test.
- [x] Regenerated and committed the inherited npm lockfile during the first CI correction pass; `npm ci` now succeeds from the committed lockfile.
- [x] The dedicated Step 06 CI workflow now runs install, tests, query-security checks, typecheck, and remote smoke test on pushes to this working branch and pull requests to fork main.
- [ ] Test the deployed server in Claude and capture `claude.png`.
- [ ] In both Claude and ChatGPT, demonstrate paging through orders and creating an order; capture `chatgpt.png` and any additional screenshots needed. Use a clearly identified test customer and verify the resulting order. Do not use production customer data.
- [x] Corrected `package.json` and `package-lock.json` names to `learn-mcp-step-06`; corrected the remote smoke test default URL and MCP client label to Step 06.
- [x] Reviewed the Step 06 tracked tree: `.dev.vars.example` is the only vars file; `.dev.vars`, `.env`, and Wrangler local state are excluded by `.gitignore`. Reviewed the source and migration files for common GitHub, cloud-key, bearer-token, private-key, and credential-bearing Postgres URL patterns; no matches were found. The example values are placeholders, and `wrangler.jsonc` contains public Worker/resource identifiers plus a placeholder local connection string, not credentials.
- [ ] Complete a full history-aware secret scan before tagging. The targeted current-tree review does not prove that an older commit never contained a secret.
- [ ] Commit the completed notes, code and screenshots to your fork's `main`; then create and push the immutable `step-06-done` tag. Submit through the bootcamp form, not a pull request to the upstream bootcamp repository.

Step 05 remains a separate Worker and D1 database; it was not changed during Step 06 Hyperdrive or tenant-isolation work.

## Reflection

What I learned: PostgreSQL RLS must be forced and paired with transaction-local tenant context, composite tenant keys, and a least-privilege connector role.

What was hard and how I got past it: The first MCP connection targeted the wrong Neon branch; I traced the Hyperdrive endpoint, corrected it to the Step 06 branch, restarted the pool, and retested the live tools.

What I will learn next on my own: Verify cursor pagination and a clearly marked test order in both Claude and ChatGPT, then complete the final submission checks.
