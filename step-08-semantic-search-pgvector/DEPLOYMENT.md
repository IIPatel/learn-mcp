# Step 08 deployment handoff

The Worker must not be deployed until its two Step 08 Hyperdrive bindings are created. The Step 07 Hyperdrive IDs must never be reused here.

## Neon resources already provisioned

- Neon project: `snowy-thunder-02226153`
- Step 08 branch: `br-lively-wildflower-bih2dcwv`
- Shared database: `neondb`
- Enterprise database: `step08_enterprise`
- Application role: `mcp_step08` (NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB)
- Both databases have pgvector, semantic tables, HNSW indexes, product embeddings, seeded policy passages and forced tenant RLS.

## Create the two Hyperdrive configurations

In Cloudflare Dashboard → Workers & Pages → Hyperdrive, create two PostgreSQL configurations using the Step 08 Neon branch and the `mcp_step08` role:

| Hyperdrive name | Database |
|---|---|
| `learn-mcp-step-08-shared` | `neondb` |
| `learn-mcp-step-08-enterprise` | `step08_enterprise` |

Use the Neon branch connection details, TLS/SSL mode `require`, and the database-specific name shown above. Do not paste connection strings or passwords into GitHub, source files, or chat.

Copy the resulting Hyperdrive configuration IDs into `wrangler.jsonc`:

- `HYPERDRIVE_SHARED` → replace `SET_STEP_08_SHARED_HYPERDRIVE_ID`
- `HYPERDRIVE_ENTERPRISE` → replace `SET_STEP_08_ENTERPRISE_HYPERDRIVE_ID`

## Configure secrets and deploy

From `step-08-semantic-search-pgvector/`:

1. Generate two independent random secrets locally.
2. Run `npx wrangler secret put BETTER_AUTH_SECRET` and `npx wrangler secret put MIGRATION_SECRET`.
3. Run `npm ci`, `npm run typecheck`, `npm test`, `npm run test:security`, and `npm run eval:retrieval`.
4. Run `npx wrangler deploy`.
5. Initialize the new D1 auth database by POSTing to `/migrate` with `Authorization: Bearer <MIGRATION_SECRET>`.
6. Verify `/mcp`, OAuth sign-in, `search_sales_policy`, `find_products`, `add_policy_document`, and cross-tenant isolation.

The Step 08 D1 database and KV namespace have already been created. The new Worker has not been deployed, and the two Hyperdrive IDs and Worker secrets are intentionally not guessed or copied from Step 07.
