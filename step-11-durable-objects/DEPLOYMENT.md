# Step 11 deployment

Worker: `learn-mcp-step-11`
Endpoint: `https://learn-mcp-step-11.ipatel-me.workers.dev/mcp`

This step adds the SQLite-backed `UserState` Durable Object. Its deterministic name is derived only from the verified tenant and user IDs: `org:<orgId>:user:<userId>`.

The Step 11 Worker has its own D1 authentication database and KV namespace. The Hyperdrive bindings currently point to the existing Step 10 Neon configurations because the Neon project refused a new branch with `branches limit exceeded`; do not use this Worker for cross-step destructive testing until a separate Neon branch is available.

Required Worker secrets: `BETTER_AUTH_SECRET` and `MIGRATION_SECRET`. They must be set on the Step 11 Worker, not committed to this repository.

The GitHub Actions workflow validates the UI bundle, TypeScript, Vitest suite and deploys the Worker. It requires the repository Actions secret `CLOUDFLARE_API_TOKEN`.

The order submission uses the draft UUID as the Neon order ID, so a retry after a successful database write but before draft cleanup resolves to the same order rather than creating a duplicate.
