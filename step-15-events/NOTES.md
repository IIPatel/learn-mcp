# Step 15 — Events implementation notes

Live MCP endpoint: https://learn-mcp-step-15.yolkova.workers.dev/mcp

## Release and verification record

- Release source branch: `bootcamp/step-15-events`.
- Verified release commit: `4b00299a2578ef5cdf427cfd50e8d63ea0a8d53a`.
- GitHub Actions run: [Step 15 validation and release run #43](https://github.com/IIPatel/learn-mcp/actions/runs/48942910967) — completed successfully.
- The run passed migration invariants, a disposable PostgreSQL 17 migration/RLS test, typechecking, unit tests, Cloudflare build-output checks, Worker deployment, OAuth discovery, sign-in, unauthenticated MCP challenge, both Neon database checks, live Claude CIMD authorization, and outbound CIMD metadata transport checks.
- The Cloudflare build artifact was uploaded as `step-15-cloudflare-build-output` (2.16 MB; retained until 15 December 2026).
- The deployed Worker is `learn-mcp-step-15` in the 2nd Cloudflare account. Its current deployed version is serving 100% of traffic. Its bindings and queue/scheduled triggers were independently inspected after deployment.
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

- Pushes to this branch run validation only: migration invariants, disposable PostgreSQL 17 migration/RLS checks, typecheck/unit tests, and Cloudflare build validation.
- Deployment now requires a separate manual `workflow_dispatch` with `deploy=true`; documentation-only commits cannot silently redeploy the Worker.
- The successful release run above predates this workflow hardening and did deploy only after its validation gates passed.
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

The Step 15 Worker no longer creates a second Better Auth authorization server against the shared Step 14 D1 database. It is now a remote OAuth resource server: `createMcpProtectedRequestHandler` verifies access-token signatures against Step 14's public JWKS at `https://learn-mcp-step-14.yolkova.workers.dev/api/auth/jwks`.

The verifier pins:
- Issuer: `https://learn-mcp-step-14.yolkova.workers.dev/api/auth`.
- Audience: `https://learn-mcp-step-15.yolkova.workers.dev/mcp`.
- Access-token type: `at+jwt`, with the `azp` claim required.
- Required scope: `mcp:tools`.
- Expiration and signature: verified by the remote-JWKS JWT verifier.

Step 14's organization claim is read from its existing origin-level `/claims/organization_id` namespace. Step 15 still queries the shared Step 14 D1 `member` table for the user's current membership and role on every MCP request. The existing revoked-task handling and delivery-time membership rechecks remain in place. No Step 14 application source, secret, Worker, or deployment was changed.

A read-only inspection of the live Step 14 D1 OAuth registry confirmed that the Step 15 resource already exists and both registered CIMD clients (Claude and ChatGPT) are linked to it. No new client-resource links were needed.

The Step 15 deployment workflow no longer asks for or injects `STEP14_BETTER_AUTH_SECRET`; Step 15 only needs Step 14's public JWKS. Pushes run validation and Cloudflare build checks only. Deployment remains a separate manual `workflow_dispatch` with `deploy=true`.

Automated coverage now includes valid Step 14-signed tokens, invalid signatures, wrong issuers, wrong audiences, expired tokens, missing required scope, active tenant membership, and cross-tenant/non-member denial. CI run #63 exposed test-fixture and stale test expectations and correctly stopped before build/deployment. A subsequent validation run is pending; do not describe this repair as deployed until that run and the post-deploy live checks pass.
