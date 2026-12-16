# Step 17 deployment

Worker: `learn-mcp-step-17` (not yet deployed)  
Planned MCP endpoint: `https://learn-mcp-step-17.yolkova.workers.dev/mcp`  
Git branch: `bootcamp/step-17-testing-and-observability`

## Independent resources created

- Neon project: `gentle-firefly-09639264`.
- Shared branch: `step-17-shared` (`br-aged-frog-biaou9bd`), parent Step 16 shared branch.
- Enterprise branch: `step-17-enterprise` (`br-wandering-brook-biaue6ta`), parent Step 16 enterprise branch.
- Dedicated D1 authentication database: `learn-mcp-step-17-auth` (`44a2f709-7a72-40af-8af0-bf5e867904c8`).
- Dedicated company-settings KV namespace: `learn-mcp-step-17-company-settings` (`fa9ab070e5eb4d1085a52baff0d6d3cf`).
- Queues: `learn-mcp-step-17-order-imports`, `learn-mcp-step-17-order-imports-dlq`, `learn-mcp-step-17-business-events`, and `learn-mcp-step-17-business-events-dlq`.
- Least-privilege database roles created on their respective branches: `mcp_step17_shared` and `mcp_step17_enterprise` (read/write, non-superuser, no RLS bypass).
- Direct (unpooled) Neon endpoints: shared `ep-tiny-credit-biggul8o.c-5.ap-southeast-1.aws.neon.tech`; enterprise `ep-jolly-sun-bi51eohz.c-5.ap-southeast-1.aws.neon.tech`; port `5432`, database `neondb`.
- Hyperdrive configurations are deliberately pending. Their credentials must be entered directly in Cloudflare; no Step 16 credentials or owner-level role is reused.

## Deployment gate

Do not deploy until both Step 17 Hyperdrive configurations are created from the Step 17 branch endpoints using the matching `mcp_step17_*` roles, the IDs are set in `cloudflare.config.ts`, runtime secrets are configured, D1 and Neon migrations are applied, and CI passes. The shared and enterprise Hyperdrive configurations must each have query caching disabled.

No Step 17 Worker is currently published, and the planned URL must not be described as live until deployment and the live smoke test succeed.
