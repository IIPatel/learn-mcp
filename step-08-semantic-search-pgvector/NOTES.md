Live MCP URL: https://learn-mcp-step-08.ipatel-me.workers.dev/mcp

# Step 08 implementation notes

## Architecture
- Worker target: `learn-mcp-step-08`.
- Workers AI model: `@cf/baai/bge-m3`, 1,024 dimensions.
- Search storage: Neon PostgreSQL with pgvector; no Cloudflare Vectorize.
- Neon project: `snowy-thunder-02226153`.
- Step 08 Neon branch: `br-lively-wildflower-bih2dcwv`.
- Shared database: `neondb`.
- Enterprise database: `step08_enterprise` (separate PostgreSQL database on the Step 08 branch; a second Neon branch could not be created because the project branch quota was reached).
- Application role: `mcp_step08`, NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB.
- Step 08 auth D1: `0a90a88e-97f6-419f-abfd-3e12d60d0b4c` (Better Auth and tenant tables/indexes cloned from Step 07 schema; no user/session data copied).
- Step 08 settings KV: `60b2406298ea45ca9e54834e5d2eaae9`.\n- Step 08 shared Hyperdrive: `26274a379388463380ceda7e6f3f8abf` → `neondb`.\n- Step 08 enterprise Hyperdrive: `cccbf5e48447417985d8f64905281b8a` → `step08_enterprise`.
- Both Step 08 databases have pgvector, semantic tables, HNSW indexes, product descriptions and embeddings, and forced tenant RLS.
- Both databases contain policy fixtures for the company IDs used by the retrieval evaluation.

## Tools implemented
- `search_sales_policy`: tenant-scoped semantic retrieval, top three, document/line citations and threshold-based abstention.
- `find_products`: tenant-scoped semantic product search by product descriptions.
- `add_policy_document`: admin-only document replacement; one embedded passage per non-empty rule line.

## Verified results
- Neon RLS checks passed in both databases: each company saw its six own passages, zero passages from the other company, and zero rows without tenant context.
- Real BGE-M3 retrieval evaluation at threshold 0.55: 10/10 answerable questions found the expected document/line in the top three; 2/2 off-topic questions correctly abstained.
- Product search test: "reusable bag for shopping groceries" ranked Canvas Tote first (similarity approximately 0.775).
- Product-code experiment: semantic-only search ranked the exact product first in 1/3 code queries; lexical exact matching found 3/3 and the hybrid path returned the exact code match first in 3/3. This justified adding a lexical code/name fallback beside semantic search.
- `npm ci` passed.
- `npm run typecheck` passed in GitHub Actions.
- `npm run check:migration` passed in GitHub Actions.
- GitHub Actions run `47639428143` passed: `npm ci`, `npm run typecheck`, `npm run check:migration`, all Vitest tests, `npm run test:security`, and deterministic `npm run eval:retrieval`.

## Index and cost observations
- HNSW indexes exist on policy passage embeddings and product description embeddings.
- `EXPLAIN (ANALYZE, BUFFERS)` on the current six-passage tenant dataset chose a tenant-key bitmap scan plus exact sort, not HNSW: 0.155 ms shared and 0.109 ms enterprise. This is appropriate at this size; retain HNSW for growth and re-check the plan as the corpus expands.
- Raw vector storage is 1,024 × 4 bytes = 4,096 bytes per passage, or about 4.1 MB per 1,000 vectors before text, row and index overhead.
- Cloudflare lists BGE-M3 at $0.0118 per million input tokens. At an illustrative 80 tokens per passage, embedding 1,000 passages costs about $0.00094; 1,000 queries at 20 tokens each add about $0.00024. Actual token counts vary. Workers AI also has a daily free neuron allocation; see the pricing reference below.
- Pricing reference: https://developers.cloudflare.com/workers-ai/models/bge-m3/ and https://developers.cloudflare.com/workers-ai/platform/pricing/

## Deployment gate
- [x] Step 08 D1 database and KV namespace created; D1 schema cloned without copying user data.
- [ ] Create two Step 08 Hyperdrive configs for the Step 08 Neon branch (shared `neondb`; enterprise `step08_enterprise`).
- [ ] Replace the two Step 08 Hyperdrive ID placeholders in `wrangler.jsonc`.
- [ ] Set independent `BETTER_AUTH_SECRET` and `MIGRATION_SECRET` Worker secrets.
- [ ] Deploy `learn-mcp-step-08`, initialize D1 auth migrations, and verify live `/mcp`.
- [x] Run final CI green.\n- [ ] Test in Claude and ChatGPT.
- [ ] Add the required screenshots and project-defence link.
- [ ] Tag `step-08-done` and update the bootcamp submission form.

## Reflection
What I learned: To be completed in my own words after the final live deployment.
What was hard and how I got past it: To be completed in my own words.
What I will learn next on my own: How MCP Apps present retrieved data in an intent-driven interface.
