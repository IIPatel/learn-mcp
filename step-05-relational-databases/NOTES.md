# Step 05 — Relational Databases and Normal Forms

**Live MCP URL:** Pending Neon setup and deployment.

## Status

- [x] Dedicated working branch created: `bootcamp/step-05-relational-databases`
- [x] Step 04 application source copied into this step's folder as the starting point
- [x] Dedicated Step 05 D1 authentication database created in Cloudflare
- [ ] Neon project and isolated `step-05` / development branches created
- [ ] PostgreSQL schema, migrations and migration runner implemented
- [ ] 1NF, 2NF and 3NF walkthrough with anomalies documented
- [ ] Tenant-safe composite keys and foreign keys verified
- [ ] Three fixed-query, read-only MCP tools implemented
- [ ] Automated integration tests run against a real test database
- [ ] Fresh Neon branch migration verification
- [ ] Worker deployed and live `/mcp` smoke-tested
- [ ] Claude and ChatGPT manual tests and screenshots
- [ ] Final reflection, tag and submission

## Architecture decisions

- Better Auth and company membership remain in the dedicated D1 database.
- Neon PostgreSQL becomes the business-data system of record.
- The old KV notes store and notes tools are removed from this step's Worker.
- Every business table is tenant-owned; tenant identity is derived from verified OAuth context, never from tool arguments.
- SQL is fixed and parameterized in server code. The model chooses a named business question, never arbitrary SQL.
- The order-line `unit_price` is retained as the historical transaction price even if the catalogue price changes.
- Migrations are numbered, applied in order and recorded in a migration ledger.

## Learning record

Before implementation, work through the official Step 05 reading list and explain each SQL statement and expected result before execution. The 1NF/2NF/3NF walkthrough and ER diagram will be added here as the schema is built.

## Outstanding external setup

Create a Neon project and a dedicated branch named `step-05`, then a child development branch. Do not reuse a production database or the Step 04 resources. Keep the connection string out of Git; provide it only as a Wrangler secret and local `.dev.vars`.
