# Step 17 deployment

Worker: `learn-mcp-step-17` (deployment gated on verified tests)  
Planned MCP endpoint: `https://learn-mcp-step-17.yolkova.workers.dev/mcp`  
Git branch: `bootcamp/step-17-testing-and-observability`

## Independent resources

- Neon project: `gentle-firefly-09639264`.
- Shared branch: `step-17-shared` (`br-aged-frog-biaou9bd`).
- Enterprise branch: `step-17-enterprise` (`br-wandering-brook-biaue6ta`).
- D1 authentication database: `learn-mcp-step-17-auth` (`44a2f709-7a72-40af-8af0-bf5e867904c8`).
- KV namespace: `learn-mcp-step-17-company-settings` (`fa9ab070e5eb4d1085a52baff0d6d3cf`).
- Queues: `learn-mcp-step-17-order-imports`, `learn-mcp-step-17-order-imports-dlq`, `learn-mcp-step-17-business-events`, `learn-mcp-step-17-business-events-dlq`.
- Enterprise Hyperdrive: `learn-mcp-step-17-enterprise` (`d97bcccbdb74484aa4198d171106a788`).
- Shared Hyperdrive: pending safe credential handoff; do not reuse Step 16's connection or credentials.

Do not deploy until the shared Hyperdrive binding is provisioned, secrets are set, migrations are applied, and CI passes.
