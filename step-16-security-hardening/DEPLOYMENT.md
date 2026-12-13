# Step 16 deployment

Worker: `learn-mcp-step-16` (deployment gated on successful validation)  
Planned MCP endpoint: `https://learn-mcp-step-16.yolkova.workers.dev/mcp`  
Git branch: `bootcamp/step-16-security-hardening`

## Provisioned resources

- Neon project: `gentle-firefly-09639264`.
- Shared branch: `step-16-shared` — `br-dark-credit-biu28n8l`.
- Enterprise branch: `step-16-enterprise` — `br-dry-mouse-bimq6sdg`.
- Dedicated D1 authentication database: `learn-mcp-step-16-auth` — `4fa5f351-35de-49f4-b40d-9c7872e637d0`.
- Dedicated company-settings KV namespace: `learn-mcp-step-16-company-settings` — `8195408502494e54953a234f3b80637a`.
- Queues: `learn-mcp-step-16-order-imports`, `learn-mcp-step-16-order-imports-dlq`, `learn-mcp-step-16-business-events`, and `learn-mcp-step-16-business-events-dlq`.
- Shared Hyperdrive: `learn-mcp-step-16-shared` — `73b15ef1fe1640c38163457c26a4fb25`, PostgreSQL role `mcp_step16_shared`.
- Enterprise Hyperdrive: `learn-mcp-step-16-enterprise` — `c7505cfdd1a5408a8375bc8374eda67e`, PostgreSQL role `mcp_step16_enterprise`.

Both Hyperdrive configurations use TLS PostgreSQL connections and have query caching disabled. The dedicated roles are non-superuser and do not have BYPASSRLS. Their credentials are stored in Cloudflare Hyperdrive and are not committed to Git.

The Step 16 application passed the CI validation/build workflow on commit `2bd08f41d28dfcf5924deaf2ea7f7ae23b2b8db7`. That run did not deploy; deployment and live checks remain gated.

## Deployment and live verification

The GitHub Actions workflow deploys only on an explicit workflow-dispatch approval or a push whose exact commit message is:

`Deploy verified Step 16 release`

The deployment path checks for the configured Cloudflare token and three persistent repository secrets:
- `STEP16_BETTER_AUTH_SECRET`
- `STEP16_MIGRATION_SECRET`
- `STEP16_CONFIRMATION_HMAC_KEY`

Each application secret must be at least 32 characters. The workflow then builds and deploys the Worker, applies the independent Step 16 authentication schema, and checks OAuth discovery, JWKS, sign-in, the unauthenticated MCP challenge, both Hyperdrive databases, and outbound CIMD metadata transport.

Expected endpoint after a successful deployment: `https://learn-mcp-step-16.yolkova.workers.dev/mcp`. Do not describe it as live until the deployment workflow and its live checks complete successfully.

Step 16 has its own authentication database; Step 15 accounts and sessions are not migrated. Register a Step 16 account after deployment before connecting Claude or ChatGPT.

## Submission evidence still required

After the live connection works, capture real `claude.png` and `chatgpt.png` evidence in this folder, showing the requested security/refusal and successful operation in each client. Complete the personal reflection in `NOTES.md`. Do not fabricate screenshots or create the `step-16-done` tag until deployment, live checks and evidence are complete.
