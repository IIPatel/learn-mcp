Live MCP URL: https://learn-mcp-step-08.ipatel-me.workers.dev/mcp

# Step 08 implementation notes

## Architecture
- Independent Worker name: learn-mcp-step-08.
- Workers AI model: @cf/baai/bge-m3 (1,024 dimensions).
- Search storage: pgvector in Neon; no Cloudflare Vectorize.
- Shared Step 08 Neon branch: br-lively-wildflower-bih2dcwv / database neondb.
- Step 08 enterprise database: step08_enterprise (same Step 08 Neon branch; isolated database, not a separate Neon branch because the project branch quota was reached).
- Step 08 auth D1: 0a90a88e-97f6-419f-abfd-3e12d60d0b4c.
- Step 08 settings KV: 60b2406298ea45ca9e54834e5d2eaae9.
- Both Step 08 databases use mcp_step08, NOSUPERUSER and NOBYPASSRLS, and forced tenant RLS.

## Tools implemented
- search_sales_policy: tenant-scoped semantic retrieval, top three, citations and abstention.
- find_products: tenant-scoped product-description semantic search; lazily embeds descriptions on first search.
- add_policy_document: admin-only document replacement, one passage per non-empty source line, embedded by Workers AI.

## Verification status
- [ ] Step 08 code committed and typechecked.
- [ ] Step 08 database migrations verified in both databases.
- [ ] Retrieval evaluation (12 questions) run with the real model; record top-three and abstention rates.
- [ ] Cross-tenant SQL test passed on both databases.
- [ ] Worker deployed and /mcp smoke-tested.
- [ ] Claude and ChatGPT demonstrations and screenshots added.
- [ ] Project defence recorded and linked.
- [ ] step-08-done tag and bootcamp submission form updated.

## Reflection
What I learned: To be completed after running the implementation and retrieval evaluation.
What was hard and how I got past it: To be completed after verification.
What I will learn next on my own: How MCP Apps present retrieved data in an intent-driven interface.
