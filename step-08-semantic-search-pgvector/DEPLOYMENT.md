# Step 08 deployment record

<badge>Deployed 6 December 2026</badge>

## Live Worker

- Worker: `learn-mcp-step-08`
- MCP endpoint: https://learn-mcp-step-08.ipatel-me.workers.dev/mcp
- Worker version: `3ba018d9-6539-4e63-951d-3828b36eadda`
- Cloudflare Workers Build: `bb6e5eaf-35cc-4ef6-aee7-6c738c563653` (success; latest deploy)
- Build trigger: `3d9c68aa-ecbe-42d6-950c-7b1690babaa3`
- Source branch: `step-08-semantic-search-pgvector`
- Build root: `step-08-semantic-search-pgvector`

## Cloudflare resources

| Binding | Resource |
|---|---|
| `AUTH_DB` | `learn-mcp-step-08-auth` — `0a90a88e-97f6-419f-abfd-3e12d60d0b4c` |
| `COMPANY_SETTINGS` | `60b2406298ea45ca9e54834e5d2eaae9` |
| `HYPERDRIVE_SHARED` | `26274a379388463380ceda7e6f3f8abf` → Neon `neondb` |
| `HYPERDRIVE_ENTERPRISE` | `cccbf5e48447417985d8f64905281b8a` → Neon `step08_enterprise` |
| `AI` | Cloudflare Workers AI |

Both Hyperdrive origins were read back from Cloudflare and confirmed to point to the intended Step 08 Neon databases. Credentials are held in Cloudflare and are not stored in this repository.

## Secrets and D1

- Independent `BETTER_AUTH_SECRET` and `MIGRATION_SECRET` are stored as Worker secret bindings.
- The Step 08 D1 auth schema was provisioned from the Step 07 schema definitions, without copying user, session, token, or other user data.
- D1 tables for Better Auth, organizations, memberships, invitations, OAuth clients/tokens, and `tenant_config` are present.
- `tenant_config_tier_idx` is present.
- `GET /api/auth/ok` returns HTTP 200.
- The internal Better Auth migration endpoint exists at `POST /__internal/migrate`; it has not been separately invoked because the complete schema and tenant-config table/index were already provisioned. Authenticated signup/sign-in still needs a fresh-account end-to-end test.

## Live smoke checks

| Request | Result |
|---|---|
| `GET /` | HTTP 404 (expected; no root page) |
| `GET /mcp` without token | HTTP 401 with OAuth protected-resource challenge |
| `GET /.well-known/oauth-protected-resource` | HTTP 200 |
| `GET /api/auth/.well-known/oauth-authorization-server` | HTTP 200 |
| `GET /api/auth/ok` | HTTP 200 |\n| `GET /sign-in` and `/sign-up` | HTTP 200 |\n| Unauthenticated MCP `POST /mcp` | HTTP 401 with auth gate intact |

## Remaining acceptance checks

- [x] Worker deployed from the Step 08 branch; live `/mcp` endpoint responds with the expected OAuth challenge when unauthenticated.
- [x] Authenticated Claude MCP connection exercised; cited policy answer and off-topic abstention verified.
- [x] ChatGPT client evidence screenshots committed in the Step 08 folder.
- [x] Shared and enterprise policy fixtures, product descriptions and real embeddings verified in Neon; tenant RLS checks recorded in `NOTES.md`.
- [ ] Record the required project defence (up to five minutes) and add its public link to `NOTES.md`.
- [ ] After the defence is recorded, tag the final Step 08 commit `step-08-done` and push the tag.
- [ ] Submit/update the bootcamp form with the fork URL, last completed step (8), live MCP URL and defence link.

## Reproducible build and CI

- GitHub Actions run `47639489254`: all Step 08 verification checks passed.
- Cloudflare Workers Build `0038f644-9456-458f-9549-176b1d8f89ad`: build and deploy command completed successfully.
- The Worker is built from the branch using Cloudflare Workers Builds; subsequent pushes to this branch trigger redeployment.

