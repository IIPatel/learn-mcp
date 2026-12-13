# Step 16 deployment

Worker: `learn-mcp-step-16` (not deployed yet)  
Planned MCP endpoint: `https://learn-mcp-step-16.yolkova.workers.dev/mcp`  
Git branch: `bootcamp/step-16-security-hardening`

## Current resource status

- Neon project: `learn-mcp-step-14` (`gentle-firefly-09639264`).
- New shared branch: `step-16-shared` — `br-dark-credit-biu28n8l`, created as a child of the verified Step 15 shared branch.
- New enterprise branch: `step-16-enterprise` — `br-dry-mouse-bimq6sdg`, created as a child of the verified Step 15 enterprise branch.
- Dedicated D1 authentication database: `learn-mcp-step-16-auth` — `4fa5f351-35de-49f4-b40d-9c7872e637d0`.
- Dedicated company-settings KV namespace: `learn-mcp-step-16-company-settings` — `8195408502494e54953a234f3b80637a`.
- Queues created: `learn-mcp-step-16-order-imports`, `learn-mcp-step-16-order-imports-dlq`, `learn-mcp-step-16-business-events`, `learn-mcp-step-16-business-events-dlq`.
- Two Hyperdrive configurations are still pending: create `learn-mcp-step-16-shared` and `learn-mcp-step-16-enterprise` from the corresponding Step 16 Neon branch connection strings. Their generated IDs must replace the zero/one placeholders in `cloudflare.config.ts`. Do not reuse Step 15 Hyperdrive IDs.
- Worker deployment will create the independent SQLite Durable Object namespaces `UserState` (per user) and `TenantAudit` (per company), plus Workflow `generate-sales-report-step-16`.

The Step 16 application and Cloudflare build are validated, but the live Worker does not exist yet. The deployment workflow is deliberately gated and refuses to deploy while either Hyperdrive ID is still a placeholder.

## Required one-time setup

### 1. Create the two Hyperdrive configurations

In Cloudflare Dashboard → Workers & Pages → Hyperdrive, create two PostgreSQL configurations:

- `learn-mcp-step-16-shared`: use the connection string from Neon branch `step-16-shared`.
- `learn-mcp-step-16-enterprise`: use the connection string from Neon branch `step-16-enterprise`.

Use the existing `mcp_connector` database role, TLS/SSL required, and the same connection/pooling settings as the verified Step 15 Hyperdrive configurations. Enter the connection strings directly into Cloudflare; do not paste passwords or connection strings into chat or commit them. Copy the two generated Hyperdrive IDs and replace the corresponding placeholders in `cloudflare.config.ts`.

### 2. Add persistent GitHub Actions secrets

In GitHub repository Settings → Secrets and variables → Actions, add:

- `STEP16_BETTER_AUTH_SECRET`
- `STEP16_MIGRATION_SECRET`
- `STEP16_CONFIRMATION_HMAC_KEY`

Each must be a securely generated random value of at least 32 bytes (for example, a 64-character hex value). Keep the same values across deployments: rotating the Better Auth secret can invalidate sessions, and rotating the HMAC key invalidates outstanding confirmations. Do not share the values in chat or commit them.

The existing `CLOUDFLARE_API_TOKEN2` repository secret is also required by the deployment workflow.

## Deployment and live verification

After the two Hyperdrive IDs and three persistent secrets are in place, trigger the deployment by pushing a commit to this branch with the exact message:

`Deploy verified Step 16 release`

The workflow then:

1. Rechecks that both Hyperdrive IDs are real and all secrets are present and long enough.
2. Deploys the already-built Worker to the verified Cloudflare account.
3. Applies the independent Step 16 Better Auth/D1 schema using the protected migration route.
4. Checks the live OAuth metadata, public JWKS shape, sign-in page and unauthenticated `/mcp` 401 challenge.
5. Checks both Step 16 Neon Hyperdrive connections and required database tables.
6. Runs the outbound CIMD metadata-transport diagnostic.

The expected live endpoint after deployment is `https://learn-mcp-step-16.yolkova.workers.dev/mcp`. Until the workflow reports success, do not describe it as live or connect production clients to it.

Step 16 has its own empty authentication database; Step 15 user accounts and sessions are not migrated. Register a Step 16 account after deployment, then connect the Worker in Claude and ChatGPT.

## Submission evidence still required

The official Step 16 README requires real client evidence. After the live connection works, capture and commit `claude.png` and `chatgpt.png` in this folder, showing the requested security/refusal and successful operation in each client. Complete the personal reflection in `NOTES.md`. Do not fabricate screenshots or create the `step-16-done` tag until deployment, live checks and evidence are complete.
