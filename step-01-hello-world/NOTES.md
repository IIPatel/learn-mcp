# Step 01: Hello World

**Deployed MCP URL:** `https://learn-mcp-step-01.ipatel-me.workers.dev/mcp` (Cloudflare deployment verified; live MCP tool-call smoke test still pending).

## Implementation

- TypeScript Worker using Cloudflare Agents SDK `createMcpHandler` and MCP SDK v2.
- The handler is created once at module scope; `createServer()` constructs a fresh server for each request.
- `greet` requires a non-empty name (1–100 characters).
- `get_time` accepts an optional IANA timezone and defaults to UTC. Invalid timezone names return a tool error.
- Stateless JSON response mode is enabled for simple remote-client interoperability.

## Run and validate

Pull requests to the fork's `main` branch are validated by `.github/workflows/bootcamp-steps.yml` (Step 01 type-check and Workers Vitest concurrency test). The CI install uses npm's legacy peer resolver as a workaround for an npm Arborist crash observed on the GitHub-hosted runner; package versions remain explicitly declared.

From this directory:

```bash
npm install
npm run typecheck
npm test
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. Use the MCP Inspector with that URL and test both tools.

The Workers Vitest test sends 20 concurrent `tools/call` requests with distinct names and checks that each response contains its own name.

## Build artifact

The PR validation workflow builds and uploads `learn-mcp-step-01-bundle` and `learn-mcp-step-02-bundle`; each artifact contains the exact output directory produced by Wrangler's dry-run bundler.

The fork's `Build deployment artifacts — Steps 01–02` workflow runs the same validation checks, then executes `npx wrangler deploy --dry-run --outdir dist` and uploads the exact Wrangler bundle as a short-lived GitHub Actions artifact. The separate `.github/workflows/deploy-workers.yml` workflow deploys both Workers using the repository Actions secret `CLOUDFLARE_API_TOKEN`; the token is never committed or printed in logs.

## Deploy

Deployment completed by GitHub Actions run [#2](https://github.com/IIPatel/learn-mcp/actions/runs/46043701703). Both validation jobs and both Wrangler deploy steps succeeded. Cloudflare reports the Wrangler version active at 100%.

```bash
npm run deploy
```

The Worker is deployed on `workers.dev`; connect the URL above to an MCP client and test `greet` and `get_time`.

## Environment and security

- No secrets are required for Step 01.
- `.dev.vars.example` is a placeholder only; do not commit real `.dev.vars` files.
- Worker name: `learn-mcp-step-01`.
- Existing `etsy-mcp` and `shineon-mcp` Workers are out of scope and must not be modified.

## Client evidence

- ChatGPT custom MCP connectivity is a supported target; end-to-end client connection and tool invocation remain to be tested.
- Deployment trigger: a commit to either Step 01 or Step 02 directory on `bootcamp/steps-00-02` runs both validation jobs and deploys both isolated Workers.
- Claude screenshot evidence remains pending; do not claim Claude testing until it has actually been performed.
