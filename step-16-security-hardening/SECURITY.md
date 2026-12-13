# Step 16 security threat model and controls

## Scope and boundary

Step 16 is a separate Cloudflare Worker and OAuth issuer. It owns its own authentication database, KV namespace, Hyperdrive configurations, queues and Neon branches. It does not reuse the Step 14/15 Worker or their mutable resources. Its access-token audience is the Step 16 MCP resource URL. Tenant identity comes only from a verified OAuth claim and a fresh membership lookup.

## Assets

1. Access and refresh tokens, signing keys, OAuth client registrations and sessions.
2. Company membership, roles, customer/order data, settings, playbooks and reports.
3. Tenant database credentials, D1/KV bindings, HMAC confirmation secret and migration secret.
4. Draft orders and one-use confirmation nonces in per-user UserState Durable Objects; minimal company-wide audit records in a separate TenantAudit Durable Object.
5. Queue messages, Workflow/task state and business events.

## Attackers and entry points

Threat actors include a malicious tenant member, a removed or demoted member with an old token or queued job, a holder of a token issued for another audience, a malicious MCP client replaying confirmation state, and an outsider able to write customer names, CSV fields, product text or event payloads containing prompt-injection instructions.

Entry points include /mcp, /api/auth/*, protected-resource metadata, public JWKS, the secret-gated migration endpoint, queue consumers, the scheduled publisher, Workflows, tasks, events and Durable Object RPC methods.

## Ranked risks, fixes and regression proof

| Rank | Risk | Control | Regression proof |
|---|---|---|---|
| 1 | Wrong issuer, audience, expiry or token type accepted | Verify issuer, exact Step 16 audience, expiry, access-token type and azp; require baseline mcp:tools | test/auth-remote.test.ts |
| 2 | Cross-company reads/writes through guessed IDs or injected company names | Resolve company only from signed claim; re-read membership and role; transaction-local tenant context; forced RLS; fixed Hyperdrive bindings | test/tenant-auth.test.ts (mocked membership cases), test/identity.test.ts (isolated D1 membership fixture), test/tenant-rls.integration.sql (ephemeral PostgreSQL fixture across customers, products, orders and order_items); legacy test/tenancy/* and test/rls-matrix.sql are historical Step 07/06 fixtures, not Step 16 proof |
| 3 | Excessive tool permissions | Per-tool requireScopes challenge plus current database role checks; admin tools require both admin scope and admin role | test/security.test.ts (scope challenge), test/authorization.test.ts (role guard unit test), test/mcp-authorization.integration.test.ts (signed JWT and authenticated MCP HTTP tool call; a member with admin scopes is refused by the role guard) |
| 4 | Destructive action without approval or confirmation replay | Form elicitation; SDK HMAC request-state codec with five-minute TTL; identity binding; signed tool/argument digest; one-use Durable Object nonce; two-call token fallback | test/security.test.ts, test/user-state.test.ts and test/audit.test.ts |
| 5 | Prompt injection in outsider-authored text | Mark customer/playbook/event text as untrusted business data; render UI values as React text nodes; enforce authorization and confirmation server-side | scripts/test-catalog-injection.ts persists a hostile synthetic catalog row in a dedicated ephemeral PostgreSQL database, invokes the registered production find_products handler, applies the production result marker, and verifies structured/text marking and no row mutation |
| 6 | Malformed or oversized inputs | Zod bounds, CSV byte/row limits and server-side validation before side effects | test/imports.test.ts and tool schema tests |
| 7 | Secrets leak through results or logs | Audit only company, actor, tool, time and outcome; never store arguments, tokens, cookies or confirmation tokens; source hygiene scan | test/audit.test.ts and scripts/check-security-hygiene.mjs |
| 8 | Stale authority in queued/background work | Re-resolve current membership and role immediately before consequential work; never forward a user's token downstream | test/workflow-authorization.test.ts and queue/event tests |
| 9 | Browser-based cross-origin abuse | Exact Origin allowlist for Step 16, Claude and ChatGPT; no-Origin native clients remain supported | test/index.test.ts origin regression cases |

## Confirmation binding

The MCP SDK createRequestStateCodec provides HMAC-SHA256 sealing, constant-time verification and a five-minute TTL. Its explicit bind callback binds the verified token subject (sub), verified organization claim and MCP method (tools/call). The signed payload additionally binds the exact tool name, tenant ID, user ID, canonical SHA-256 digest of the complete arguments, one-time nonce, expiry and action summary. The handler compares all fields with the current caller and arguments before consuming the nonce and invoking the original handler.

Clients with elicitation receive a form asking them to type CONFIRM. Clients without elicitation can call prepare_action_confirmation, receive a sealed five-minute token, and pass it to the exact destructive tool as confirmationToken after the user approves in chat. The high-impact set includes create_order, bulk_import_orders, invite_member, submit_draft, clear_draft, remove_member, close_company and approve_report. Background tasks use the same codec: tasks/get returns a sealed token for tasks/update, while tasks/cancel returns a sealed token in its confirmation-required response. The task tokens are bound to the exact task ID and protocol method.

## Defense in depth and limitations

OAuth scopes do not replace database role checks. Role checks do not replace RLS. HMAC integrity does not replace the identity/tool/argument comparison or one-use nonce. Untrusted-text labels do not replace authorization. The model is not an authorization authority.

CI proves automated regressions only. The tenant-RLS fixture and catalog-injection test use ephemeral GitHub Actions PostgreSQL databases and do not connect to either live Neon branch. The authenticated MCP role test uses a synthetic signed access token and ephemeral JWKS fixture; it exercises the MCP HTTP tool-call protocol and proves that a member is refused even when the token carries the admin scope. The catalog-injection test persists a synthetic hostile product, invokes the production find_products handler and production result marker, and verifies that the read does not mutate the row. Authenticated manual checks in Claude and ChatGPT, privacy-safe screenshots and the user's own NOTES reflection remain required before submission.
