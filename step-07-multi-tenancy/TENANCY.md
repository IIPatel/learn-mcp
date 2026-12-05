# Step 07 tenancy decision record

## Decision

Use a pool-and-silo model. Standard companies share the Step 06 PostgreSQL schema and are isolated by forced row-level security (RLS). Enterprise companies receive a dedicated Neon branch/database and a dedicated Cloudflare Hyperdrive binding. The verified OAuth organization claim is the sole source of company identity. The current D1 member row is checked on every request; its current role is authoritative. D1 tenant_config is the routing catalogue (organizationId, tier, databaseBinding). Missing configuration defaults to shared; only the fixed HYPERDRIVE_ENTERPRISE binding is accepted for enterprise tenants, and only HYPERDRIVE_SHARED for shared tenants. Workers KV settings use org:<orgId>:... keys. No user- or model-supplied company ID is accepted by a tool.

## Isolation model comparison

| Model | Isolation | Cost | Migrations | Noisy neighbours | Backup/compliance |
|---|---|---|---|---|---|
| Shared schema + RLS | Strong when every table forces RLS and app role has no BYPASSRLS | Lowest | One migration path | Shared compute | Shared backup boundary |
| Schema per tenant | Logical namespace boundary; search_path mistakes remain possible | Medium | Fan-out migrations | Shared compute | More complex per-schema restore |
| Database/project per tenant | Strongest database boundary | Highest | Fan-out migrations and version tracking | Dedicated compute possible | Per-tenant restore and compliance boundary |

## Security invariants

1. Tenant ID comes only from a verified token claim, never tool arguments.
2. Membership and current role are re-read from D1 on each request; removed members and demoted admins lose access on the next call.
3. The router accepts only fixed binding names HYPERDRIVE_SHARED and HYPERDRIVE_ENTERPRISE.
4. SQL work sets tenant ID using transaction-local set_config(..., true); pooled sessions never retain tenant context.
5. Every tenant-facing KV key is built with tenantKey.
6. Queue, Workflow, task and event payloads use TenantEnvelope; handlers revalidate membership before acting.
7. Logs contain request IDs and tenant IDs only where operationally necessary; never log access tokens, cookies, OAuth codes or database URLs.

## Lifecycle and limitations

Company selection happens during OAuth authorization. A token is bound to one company; changing company requires reconnecting. list_my_companies lists memberships and instructs the user to reconnect to switch. This deployment does not send invitation email; invitations must be accepted by a signed-in user whose verified email matches the invitation. SSO linking is deferred pending customer-owned OIDC metadata, verified domains and onboarding.

## Operational checklist

Apply the same numbered sales migrations to shared and dedicated databases. Both Step 07 Hyperdrive bindings are provisioned; only assign an organization the enterprise tier after the dedicated binding and its migration version have been verified. Keep the database connector role non-superuser and without BYPASSRLS. Run unit tests and the cross-tenant matrix before deployment. The RLS regression was executed using the least-privilege mcp_step07 login against both Step 07 Neon branches: tenant B saw zero rows when the query omitted its tenant WHERE clause, and a cross-tenant write was rejected.
