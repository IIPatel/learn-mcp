# Step 15 — Events implementation notes

Live MCP endpoint: https://learn-mcp-step-15.yolkova.workers.dev/mcp

## Release and verification record

- Release source branch: `bootcamp/step-15-events`.
- Verified repair/release commit: `58cb0db3337a9d3c592990757d26b535785017e7`.
- GitHub Actions run: [Step 15 validation and verified release run #68](https://github.com/IIPatel/learn-mcp/actions/runs/48983259682) — completed successfully.
- The run passed migration invariants, disposable PostgreSQL 17 migration/RLS checks, typechecking, all unit tests, Cloudflare build-output checks, Worker deployment, Step 14 OAuth metadata and CIMD authorization-start checks, the Step 15 unauthenticated MCP challenge, both Neon database checks, and outbound CIMD metadata transport checks.
- Build artifact: `step-15-cloudflare-build-output`, 1,051,554 bytes, SHA-256 `571f211eb03d86580a1981b7651732ab114cbec05147845d445991748ab5dcd0` (retained until 15 December 2026).
- The deployed Worker is `learn-mcp-step-15` in the 2nd Cloudflare account. Deployment ID `41b936cd-0620-4b0b-b3af-f92468785a28`; version `169e0a3c-3e61-43c2-baf3-7e00617201be` serves 100% of traffic. Its bindings and queue/scheduled triggers were independently inspected after deployment.
- Both Neon Step 15 branches (`step-15-shared` and `step-15-enterprise`) were independently checked read-only: `event_outbox` exists; RLS is enabled and forced; exactly one `tenant_isolation` policy exists; `mcp_step14` has SELECT/INSERT/UPDATE but not TRUNCATE.

## Delivery design

- Neon is the source of truth. `event_outbox` is inserted in the same transaction as `orders` / `order_items`; a rollback therefore removes both the business write and its event.
- The outbox carries the Step 7 tenant envelope fields (`org_id`, `actor_user_id`, `request_id`) and stable `event_id`.
- A one-minute Cloudflare scheduled invocation visits active tenant IDs from D1, selects each tenant's database binding, sets `app.tenant_id` inside a Neon transaction, and publishes pending rows to the dedicated business-events Queue. The outbox row is marked published only after Queue accepts it. A crash between Queue acceptance and the database commit can redeliver; that is expected and handled idempotently.
- The Queue consumer rechecks current D1 membership before delivery and fans out to each active member's Step 11 `UserState` Durable Object. The DO key is company + user, so identical user IDs in different companies cannot share subscriptions or event history.
- The DO persists subscriptions, received events, deduplication IDs and the last monthly threshold delivered to each member. A duplicate queue message is acknowledged without adding a second event.
- `list_recent_events` is the tool fallback for clients without the Events extension.
- The server currently advertises **poll delivery only**. Push and webhook are not advertised or implemented. Poll backfills committed outbox rows from Neon before advancing its cursor; poll and `create_order` share a company-scoped advisory lock, and `clock_timestamp()` provides a safe watermark.

## Client compatibility and limits

- OpenAI's current [MCP Events documentation](https://developers.openai.com/plugins/build/mcp-events) says ChatGPT supports webhook delivery only, in Work chats; polling and streaming are not supported by that integration. This Worker does not implement webhook subscriptions, so **ChatGPT event receipt has not been demonstrated** even though the Worker's OAuth and MCP endpoint checks passed.
- Claude Events support was not demonstrated in the available Claude client. The implementation retains the ordinary tools and `list_recent_events` fallback; do not claim native Claude Events delivery.
- No client-side event receipt is claimed. The six images previously stored in this folder were Step 14 Tasks/report screenshots, not Step 15 evidence; they were removed rather than misrepresented.

## Release workflow

- Ordinary pushes to this branch run validation only: migration invariants, disposable PostgreSQL 17 migration/RLS checks, typecheck/unit tests, and Cloudflare build validation.
- The verified release was triggered by the exact commit message `Deploy verified Step 15 release`; deployment runs only after all validation/build gates pass. Manual `workflow_dispatch` with `deploy=true` remains available. Documentation-only commits do not deploy.
- Authenticated protocol-level verification of `events/list` and `events/poll` still requires a short-lived MCP access token and the documented `npm run test:remote` path. The CI run did not execute that authenticated smoke test.

## Remaining submission evidence

- Genuine Step 15 client screenshots: not yet captured. Do not reuse Step 14 screenshots.
- Five-minute project-defence video/link: not yet recorded or supplied.
- `step-15-done` tag and main-branch promotion: not yet completed.
- Update the existing submission response only after the remaining evidence and promotion steps are actually complete.

## Reflection draft — personalize before submission

What I learned: I learned how a transactional outbox, a queue and per-user Durable Objects can deliver tenant-scoped business events without making the original order transaction wait for subscribers.

What was hard and how I got past it: The difficult part was keeping event delivery idempotent and tenant-safe across retries and asynchronous processing; I used forced row-level security, delivery-time membership checks, stable event IDs and automated isolation tests.

What I will learn next: I will learn how to add secure webhook delivery, including callback verification and destination-address validation, so the server can interoperate with clients that support webhook Events.

## Remote OAuth boundary repair — 2026-12-12

The Step 15 Worker no longer creates a second Better Auth authorization server against the shared Step 14 D1 database. It is a remote OAuth resource server: `createMcpProtectedRequestHandler` verifies Step 14-issued access-token signatures against a Step 15-hosted public JWKS endpoint at `https://learn-mcp-step-15.yolkova.workers.dev/.well-known/jwks.json`. That endpoint reads only the `id`, `alg`, and `publicKey` columns from the already-bound Step 14 D1 `jwks` table. It never selects or returns `privateKey`; malformed keys or any private JWK parameters fail closed.

The verifier pins:
- Issuer: `https://learn-mcp-step-14.yolkova.workers.dev/api/auth`.
- Audience: `https://learn-mcp-step-15.yolkova.workers.dev/mcp`.
- Access-token type: `at+jwt`, with the `azp` claim required.
- Required scope: `mcp:tools`.
- Expiration and signature: verified by the remote-JWKS JWT verifier.

Step 14's organization claim is read from its existing origin-level `/claims/organization_id` namespace. Step 15 still queries the shared Step 14 D1 `member` table for the user's current membership and role on every MCP request. The existing revoked-task handling and delivery-time membership rechecks remain in place. No Step 14 application source, secret, Worker, or deployment was changed.

A read-only inspection of the live Step 14 D1 OAuth registry confirmed that the Step 15 resource already exists and both registered CIMD clients (Claude and ChatGPT) are linked to it. No new client-resource links were needed.

The Step 15 deployment workflow does not ask for or inject `STEP14_BETTER_AUTH_SECRET`. Step 15 uses its existing D1 binding to read public key records and serves them from its own Worker origin, so JWT verification no longer depends on a separate HTTP request to Step 14's JWKS route. The verified release completed after all validation/build gates passed, followed by live OAuth discovery, CIMD authorization-start, MCP challenge, Neon connectivity, and CIMD transport checks.

Automated coverage now includes valid Step 14-signed tokens, invalid signatures, wrong issuers, wrong audiences, expired tokens, missing required scope, active tenant membership, and cross-tenant/non-member denial. CI run #63 exposed test-fixture and stale test expectations and correctly stopped before build/deployment. The repair is deployed and the post-deploy checks passed. Authenticated `events/list` and `events/poll` using a real user access token still require a client-side login/connection test; the CI token-verifier tests use synthetic signed tokens.


## Claude connection incident and JWKS repair — 2026-12-12

Claude completed the OAuth authorization flow but failed during MCP initialization. Cloudflare request logs showed HTTP 500 responses from Step 15 and the JWT verifier reported `Jwks failed: Not Found` while fetching Step 14's advertised JWKS route. The Step 14 D1 database did contain an active signing-key record; the issue was the cross-Worker HTTP JWKS retrieval path, not an absent signing key or a failed user authorization.

The repair is confined to Step 15. Step 15 now serves a standards-compliant public JWKS from its own `/.well-known/jwks.json` route using the already configured D1 binding. It selects only public key columns, attaches the persisted key ID as `kid`, the stored algorithm as `alg`, and signing/verification metadata. The unit tests verify the Ed25519 projection, empty-set behavior, malformed key rejection, and explicit rejection of private JWK parameters. The release smoke test checks that the live endpoint returns at least one valid public key and contains no private key parameters.

The repair PR passed the full Step 15 validation pipeline before merge: PostgreSQL migration/RLS checks, typecheck, unit tests, and Cloudflare build output. The merge itself does not deploy; the following release commit runs the same validation gates again before deployment.


## Dedicated shared JWKS service — 2026-12-12

The earlier same-Worker JWKS endpoint was replaced with a separately deployed, minimal Worker:

- Worker: `learn-mcp-jwks`.
- Public URL: `https://learn-mcp-jwks.yolkova.workers.dev/.well-known/jwks.json`.
- Step 15's verifier now fetches keys from that dedicated origin; it does not call Step 15 itself.
- The service binds the existing Step 14 D1 database (`learn-mcp-step-14-auth`, database ID `2f382fec-c37f-4253-af5b-e8a688331fba`) and executes only `SELECT id, alg, publicKey FROM jwks ORDER BY createdAt DESC`.
- It does not select `privateKey`, perform D1 writes, run migrations, issue tokens, or expose OAuth/MCP routes. Unsupported or malformed key material fails closed; private JWK parameters are explicitly rejected.
- The service accepts only GET/HEAD at `/.well-known/jwks.json`; all other paths return 404 and other methods return 405.
- Its independent source/configuration is in `jwks-worker/`. The dedicated workflow validates the source, deploys it independently, then checks the live endpoint for nonempty signing keys and absence of private JWK parameters.
- The Step 15 release workflow now smoke-tests the dedicated JWKS URL as a prerequisite to release verification.

This preserves the Step 14 issuer, key material, shared identity and membership authority while removing the same-Worker endpoint dependency. Step 14's Worker, source, secrets and database schema/data are not modified.
