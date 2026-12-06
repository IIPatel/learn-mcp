Live MCP URL: https://learn-mcp-step-08.ipatel-me.workers.dev/mcp

# Step 08 — Semantic search with pgvector

## What is deployed
- Cloudflare Worker: `learn-mcp-step-08`
- Source branch/build root: `step-08-semantic-search-pgvector`
- Embeddings: Cloudflare Workers AI `@cf/baai/bge-m3` (1,024 dimensions)
- Vector storage and retrieval: Neon PostgreSQL with pgvector and HNSW indexes
- Shared database: `neondb`; dedicated-tier database: `step08_enterprise`
- Tenant isolation: forced row-level security; tenant context is set inside each database transaction, not accepted from tool arguments
- Separate Step 08 D1 auth database and KV settings namespace; Worker secrets remain in Cloudflare and are not committed

## Tools
- `search_sales_policy`: semantic retrieval of up to three passages for the signed-in company, with document/line citations and threshold-based abstention
- `find_products`: semantic search over tenant-scoped product descriptions, with lexical matching to handle exact product codes and names
- `add_policy_document`: admin-only policy document ingestion, split into one passage per rule and embedded through Workers AI

## Verification evidence
- Latest GitHub Actions run: [47654399669](https://github.com/IIPatel/learn-mcp/actions/runs/47654399669) — passed on the screenshot commit.
- Step 08 CI checks passed, including type checking, migration checks, Vitest tests, security tests and deterministic retrieval evaluation.
- Real BGE-M3 retrieval at threshold 0.55: 10/10 answerable evaluation questions retrieved the expected document/line in the top three; 2/2 off-topic questions abstained.
- Forced-RLS checks in both databases confirmed each company sees its own six policy passages, no passages from the other company, and no rows without tenant context.
- Product semantic-search check ranked Canvas Tote first for a natural-language shopping query. A separate exact-code experiment justified retaining lexical matching alongside semantic search.
- Claude: cited discount-policy answer and explicit abstention were verified through the live MCP connection.
- ChatGPT: client evidence screenshots are committed in this folder.
- Live endpoint smoke checks are recorded in [DEPLOYMENT.md](./DEPLOYMENT.md); unauthenticated MCP access correctly returns HTTP 401.

## Design and performance notes
- The similarity threshold was kept at 0.55; the abstention rule was not weakened to make the sample query pass.
- On the small six-passage tenant corpus, `EXPLAIN (ANALYZE, BUFFERS)` selected a tenant-key bitmap scan plus exact sort rather than HNSW. Keep the index for growth and re-check the plan as the corpus expands.
- A 1,024-dimensional float32 vector is 4,096 bytes before row, text and index overhead (about 4.1 MB per 1,000 passages).
- The repeatable seed scripts now require explicit tenant IDs, define separate shared and enterprise policy fixtures, validate BGE-M3 vector dimensions, and seed product descriptions. The tenant fixtures were verified in Neon; the scripts were corrected and their GitHub Actions checks passed.

## Project defence
**Recording link:** To be added after recording the required up-to-five-minute screen-and-voice defence.

The recording must demonstrate the live tool, trace one tool call from schema through authentication and tenant context to the database and model response, explain one tenant-isolation decision and its test, and describe one implementation change.

## Reflection
What I learned: Semantic search needs more than embeddings: the query and passages must use the same model, every result must stay inside the authenticated tenant, and answers need citations plus a tested abstention path.

What was hard and how I got past it: Getting the right policy passages and product descriptions into both tenant databases was the difficult part. I made the seed scripts explicit about tenant IDs, checked the real BGE-M3 vectors and database rows, and verified both positive retrieval and off-topic abstention without lowering the threshold.

What I will learn next on my own: MCP Apps and how to present retrieved evidence in a useful, interactive client experience.

## Final submission status
- [x] Live Worker deployed; /mcp endpoint reachable
- [x] CI and deterministic retrieval evaluation green
- [x] Real-model retrieval and abstention evaluation recorded
- [x] Tenant RLS checks recorded for shared and enterprise data
- [x] Claude and ChatGPT evidence files committed
- [ ] Add the project-defence recording link
- [ ] Create and push the immutable `step-08-done` tag after the defence is recorded
- [ ] Submit/update the bootcamp form with fork URL, last completed step (8), live MCP URL and defence link
