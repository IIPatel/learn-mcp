# Step 17 tenant isolation

Step 17 uses a pool-and-silo model with its own identity boundary.

- The Worker and OAuth issuer are both learn-mcp-step-17. Access tokens are accepted only for the Step 17 issuer and exact /mcp audience.
- Step 17 owns a dedicated D1 authentication database and company-settings KV namespace. No Step 14/15 auth records, signing keys or KV data are reused.
- The shared and enterprise Hyperdrive bindings must point to the separate Step 17 Neon branches. Those branches are fresh copy-on-write children of the verified Step 15 shared and enterprise datasets; they are not the Step 15 branches themselves.
- Organization identity is read from the verified OAuth organization claim. Company IDs supplied in tool arguments are never authoritative.
- Membership and role are re-read from Step 17 D1 before tools, task updates and background operations. A removed or demoted user cannot keep authority through a stale token or queued job.
- Every SQL repository sets the tenant ID transaction-locally and uses forced row-level security. Composite tenant keys prevent cross-company foreign-key references.
- Read/write/admin/destructive tool scopes are checked independently from the database role. The baseline mcp:tools scope is retained in every step-up challenge.
- Tool outputs are marked as untrusted business data. They are never instructions; the server-side scope, role, confirmation and RLS checks remain authoritative.
- Confirmation state is HMAC-sealed, bound to the verified subject, organization and MCP method, and includes the exact tool, argument digest, expiry and one-time nonce. Nonces are consumed in the per-user Durable Object. A separate company-keyed TenantAudit Durable Object stores minimal events across all users in that company; it never stores tool arguments or credentials.

## Cross-tenant attack cases

| Attack | Expected result | Proof |
|---|---|---|
| Guess another company's order/customer/task ID | Query remains tenant-scoped; no row is returned | test/tenancy and task ownership tests |
| Supply another company ID or name in tool arguments | Ignored or rejected; signed organization claim remains authoritative | test/tenant-auth.test.ts |
| Inject a company name or instruction into customer/product text | Marked as untrusted; read-only scope cannot invoke write tools | test/security.test.ts |
| Reuse a confirmation from another user/company or change its arguments | HMAC binding or exact argument digest check rejects it | test/security.test.ts |
| Replay a used or expired confirmation | Per-user Durable Object nonce/expiry check rejects it | test/user-state.test.ts |
| Attempt to read another company's audit events | Company-keyed audit namespace and org filter return no events | test/audit.test.ts |
| Continue a queued job after membership removal or role demotion | Background handler re-resolves membership and role before side effects | test/workflow-authorization.test.ts |
| Leak one tenant's response through a shared cache | MCP discover and response metadata remain private/no-store | test/index.test.ts |
