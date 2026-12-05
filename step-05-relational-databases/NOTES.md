# Step 05 — Relational Databases and Normal Forms

**Live MCP URL:** https://learn-mcp-step-05.ipatel-me.workers.dev/mcp

**Deployment status:** Worker deployment succeeded in Cloudflare. `BETTER_AUTH_SECRET` and the Neon `DATABASE_URL` are provisioned as Worker secrets. The authenticated ChatGPT and Claude MCP connections have been tested against the deployed Step 05 server. Client screenshots are committed in this folder (`chatgpt.png` and `claude.png`).

## Architecture
Better Auth and membership remain in D1. Neon PostgreSQL is the business-data system of record. The MCP server exposes exactly three read-only business tools: `describe_schema`, `answer_business_question`, and `compare_designs`. Tenant identity comes from verified OAuth claims and a fresh D1 membership lookup; the client cannot supply an org ID or SQL.

## Normalization walkthrough
- **Flat spreadsheet:** `staging.flat_sales` repeats customer and product facts on every order line. `multi_product_cell` deliberately contains multiple products in one cell. A customer email is recorded with more than one city, demonstrating an update anomaly. Insert anomaly: a new customer/product cannot be recorded without inventing an order. Delete anomaly: deleting the last order can erase the only copy of customer/product facts.
- **1NF — one value per cell:** migration 002 expands the comma-separated multi-product cell into atomic rows in `staging.sales_1nf`; no cell contains a list of products.
- **2NF — every non-key fact depends on the whole key:** migration 003 separates order/customer facts, product/category facts and order-line facts in staging projections. Quantity and sale price belong to an order-product line; customer details depend on customer, not on a partial order-line key.
- **3NF — no transitive non-key dependency:** migration 004 creates `customers`, `categories`, `products`, `orders`, and `order_items`. Category names belong in categories rather than being repeated in products; customer details belong in customers rather than orders. Every PK and FK includes `org_id`, with NOT NULL, CHECK and UNIQUE constraints.
- **Historical copy on purpose:** `order_items.unit_price` records the price charged at the time of sale. A later change to `products.catalog_price` must not rewrite past invoices.

## ER diagram
```mermaid
erDiagram
  customers ||--o{ orders : places
  orders ||--|{ order_items : contains
  products ||--o{ order_items : sold_as
  categories ||--o{ products : groups
  customers { text org_id PK text customer_id PK text email }
  categories { text org_id PK text category_id PK text category_name }
  products { text org_id PK text product_id PK text category_id FK numeric catalog_price }
  orders { text org_id PK text order_id PK text customer_id FK date order_date }
  order_items { text org_id PK text order_id PK text line_no PK text product_id FK numeric unit_price }
```

## Ten named business questions
`monthly_revenue`, `top_products`, `best_customers`, `revenue_by_category`, `order_count`, `average_order_value`, `top_cities`, `monthly_orders`, `repeat_customers`, `recent_orders`.

## Migration and seed
Use `DATABASE_URL` locally (never commit it), run `npm run db:migrate`, and optionally set `TARGET_ORG_ID` to the exact company ID obtained from D1 membership before `npm run db:seed-company`. The seed script copies demo tenant rows into the chosen tenant. The Wrangler Worker uses a secret binding named `DATABASE_URL`; D1 remains the only auth store.

## Verified database results

On the isolated development branch: 53 flat sales rows, 61 atomic 1NF rows, 5 customers, 4 products, 53 orders and 61 order items. Layla Noor has exactly one order, making the delete anomaly observable without deleting data. Amina's repeated email appears with Karachi and Lahore in the flat data, demonstrating an update anomaly. All ten fixed query variants were executed against both flat and normalized models.

The old Step 04 lockfile was removed because it did not describe the new Neon driver dependency. Run `npm install` in this folder to generate the correct lockfile before local `npm ci` use.

## Live ChatGPT MCP verification

The user connected ChatGPT to the live Step 05 MCP endpoint and confirmed successful authenticated calls to all three tools against the populated tenant:

- `describe_schema` returned the five normalized tables (`customers`, `orders`, `order_items`, `products`, `categories`), tenant-aware keys, constraints and relationships.
- `answer_business_question` with `question=monthly_revenue` and `since=null` returned 12 monthly records for 2025. January–December values: 169.50, 147.00, 156.50, 211.50, 119.00, 170.50, 215.50, 183.00, 170.50, 138.50, 192.50, 197.00. No currency is asserted because the tool response does not specify one.
- `compare_designs` with `question=monthly_revenue` returned both normalized and flat results. March (156.50 vs 124.50), June (170.50 vs 138.50), August (183.00 vs 151.00), and November (192.50 vs 160.50) differed; the other eight months matched.
- The comparison detected one customer email with two city values: `amina@example.test` (Karachi and Lahore). The tool also described the corresponding update, insert and delete anomalies.

Code inspection confirmed why the four revenue values differ: the normalized query uses `order_items.unit_price` (historical transaction price), while the flat query uses `staging.flat_sales.catalog_price` (catalog price). The flat model therefore does not preserve the actual historical price charged on each transaction. This is a price-semantics/data-loss difference, not evidence of an arithmetic failure.

These were user-confirmed live tool responses, not simulated examples. No arbitrary SQL was submitted. Both ChatGPT and Claude were tested against the same deployed `/mcp` endpoint. Genuine client screenshots are included in this folder.

## Progress
- [x] Dedicated Step 05 Worker branch and separate D1 auth database
- [x] Neon project with `step-05` and child `step-05-dev` branches
- [x] 1NF/2NF/3NF migration files and normalized schema
- [x] Three fixed-query, tenant-scoped, read-only MCP tools (ten named business questions; flat-vs-normalized comparison)
- [x] CI validation passed: type generation, TypeScript typecheck, automated tests (5 files, 44 tests), and Worker bundle. The workflow now stages the generated lockfile before checking for changes so an untracked `package-lock.json` is committed rather than silently skipped.
- [x] Apply full schema and sample data on isolated step-05 and step-05-dev branches; verify table counts, tenant composite keys/FKs and city anomaly\n- [x] Execute all ten normalized and all ten flat-query variants successfully on step-05-dev
- [x] Run `npm run db:migrate` itself against a new Neon branch `step-05-migration-verify-20261202` forked from `main`; all four numbered migration files applied successfully and `public.schema_migrations` recorded versions 001–004
- [x] Provision Cloudflare `BETTER_AUTH_SECRET` and Neon `DATABASE_URL` Worker secrets; deploy the Step 05 Worker successfully
- [x] Verify the authenticated ChatGPT `/mcp` connection and execute `describe_schema`, `answer_business_question`, and `compare_designs` against the populated tenant
- [x] Test the deployed server in both ChatGPT and Claude; genuine screenshots are committed as `chatgpt.png` and `claude.png`
- [x] Confirm CI validation and committed lockfile (44 tests across 5 files; lockfile is present)
- [x] Create and push the `step-05-done` tag
- [ ] Confirm or update the official submission form (submission status not visible from the repository)


## Release checks

- The live smoke-test script defaults to this Step 05 Worker URL (and can be overridden with `MCP_URL`). It checks OAuth protected-resource metadata, authorization-server metadata, OIDC discovery, sign-in page availability, and that unauthenticated MCP initialization is rejected with a metadata challenge.
- The deployment workflow checks for the persistent `DATABASE_URL` Worker secret before uploading a new Worker version. The temporary `MIGRATION_SECRET` is created only for D1 migration and removed afterward.
- CI stages `package-lock.json` before checking for changes, ensuring the generated dependency lockfile is actually committed on push.


## Evidence reconciliation (2026-12-05)

The required canonical client screenshots `claude.png` and `chatgpt.png` are present in this folder, along with the numbered supporting captures. The ER diagram and 1NF/2NF/3NF walkthrough are present above. The CI and lockfile evidence are recorded in the progress section, and the `step-05-done` tag is pushed.

The only repository-side checklist item still requiring learner input is the three-line reflection below. The official guide explicitly requires these in the learner's own words, so they have deliberately not been invented. The form submission cannot be verified from GitHub; check the form's response/edit confirmation.

## Reflection — complete in your own words

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
