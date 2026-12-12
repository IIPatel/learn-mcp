# Shared OAuth JWKS Worker

A deliberately small, read-only Worker that publishes the Step 14 Better Auth signing keys to Step 15.

- Public endpoint: `https://learn-mcp-jwks.yolkova.workers.dev/.well-known/jwks.json`
- D1 binding: `AUTH_DB`, pointing to the existing shared Step 14 database.
- Query: `SELECT id, alg, publicKey FROM jwks ORDER BY createdAt DESC`.
- No private-key column is selected, no D1 writes/migrations occur, and no OAuth or MCP endpoints are exposed.
- Only GET/HEAD on the JWKS path are accepted. Other paths return 404.
- Private JWK members and malformed/unsupported keys fail closed.
- Step 15 uses this URL as its remote JWT verification JWKS URL. The JWKS Worker does not issue tokens or change the issuer.

Deploy in the 2nd Cloudflare account with D1 binding `AUTH_DB` set to database `2f382fec-c37f-4253-af5b-e8a688331fba`. Keep this Worker independently deployable from the Step 15 MCP Worker.

Release trigger: a commit beginning with `Deploy shared JWKS Worker` deploys this Worker after source validation, then performs an HTTPS live-key smoke test.
