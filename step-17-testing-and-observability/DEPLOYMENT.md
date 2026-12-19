# Step 17 deployment

**Status: deployed and smoke-tested.**

- Worker: `learn-mcp-step-17`
- Live MCP endpoint: `https://learn-mcp-step-17.yolkova.workers.dev/mcp`
- Git branch: `bootcamp/step-17-testing-and-observability`
- Cloudflare deployment ID: `07cecbb7-6734-475f-83fd-4b3a17e33b7c`
- Active Worker version: `fb7e7468-7bb1-4d75-a9d8-354d2b0e527e` (100% traffic)
- Deployment created: 2026-12-18
- CI deployment run: [50214245141](https://github.com/IIPatel/learn-mcp/actions/runs/50214245141)

## Independent resources

- Neon project: `gentle-firefly-09639264`.
- Shared branch: `step-17-shared` (`br-aged-frog-biaou9bd`).
- Enterprise branch: `step-17-enterprise` (`br-wandering-brook-biaue6ta`).
- Dedicated D1 authentication database: `learn-mcp-step-17-auth` (`44a2f709-7a72-40af-8af0-bf5e867904c8`).
- Dedicated company-settings KV namespace: `learn-mcp-step-17-company-settings` (`fa9ab070e5eb4d1085a52baff0d6d3cf`).
- Hyperdrive shared: `learn-mcp-step-17-shared` (`084e3ee3aabd4a528eccdccc7c03e471`).
- Hyperdrive enterprise: `learn-mcp-step-17-enterprise` (`cb8ec233086f49df96edec56866bef7b`).
- Queues: `learn-mcp-step-17-order-imports`, `learn-mcp-step-17-order-imports-dlq`, `learn-mcp-step-17-business-events`, and `learn-mcp-step-17-business-events-dlq`.
- Additional bindings: Workers AI, `GenerateSalesReportWorkflow`, and the one-minute scheduled trigger.
- Cloudflare Workers Logs and Traces are enabled.

## Deployment and live smoke checks

The successful deployment job uploaded the Worker and applied the D1 auth migration. Its live smoke checks confirmed:

- Unauthenticated `/mcp` returns HTTP 401 with a protected-resource challenge.
- Protected-resource metadata points to the live `/mcp` endpoint and the Step 17 `/api/auth` authorization server.
- `/sign-in` returns HTTP 200.
- The public JWKS endpoint returns a key set.
- Shared and enterprise Neon database connections are healthy, with the expected orders, tasks, report-jobs and event-outbox tables.
- The smoke script reported `mcpChallenge`, `oauthMetadata`, `sharedDatabase` and `enterpriseDatabase` as passed.

The later screenshot/evaluation documentation commits did not change Worker source or bindings. The most recent validation-only CI run is [50486326657](https://github.com/IIPatel/learn-mcp/actions/runs/50486326657); its validation job passed and deployment was skipped because that commit only added evidence/documentation.

## Credentials and secrets

Runtime secrets are configured through Cloudflare/GitHub Actions and are not stored in this repository. Do not add tokens, passwords, private keys, or connection strings to this file or to `.dev.vars.example`.
