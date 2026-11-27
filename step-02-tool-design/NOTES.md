# Step 02: Designing Good Tools

**Deployed MCP URL:** `https://learn-mcp-step-02.ipatel-me.workers.dev/mcp` (Cloudflare deployment and KV binding verified; live MCP tool-call smoke test still pending).

## Implementation

The Stockroom notes server defines four tools:

- `list_notes`: lists notes newest first; read-only annotation.
- `get_note`: retrieves a note by UUID; read-only annotation.
- `create_note`: validates and persists a title and body.
- `delete_note`: permanently deletes a note by UUID; destructive annotation.

Each tool has a specific description and bounded input schema. Missing IDs return recoverable tool errors rather than throwing an unhandled exception. Notes are stored in Cloudflare KV, not module memory.

## Cloudflare KV

- Namespace: `learn-mcp-step-02-notes`
- Namespace ID: `a464509d0fa74d748219c41c98e011aa`
- Worker binding: `NOTES`
- Worker name: `learn-mcp-step-02`

KV is eventually consistent across locations; a newly written note may not be visible immediately in another region. This is acceptable for this introductory notes exercise, but a transactional database is preferable for later production requirements.

## Run and validate

From this directory:

```bash
npm install
npm run typecheck
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. Test create → list → get → delete → get again, including invalid UUID and missing-note cases.

## Build artifact

The CI artifact names are `learn-mcp-step-01-bundle` and `learn-mcp-step-02-bundle`; each contains the output directory produced by Wrangler's dry-run bundler.

The fork's `Build deployment artifacts — Steps 01–02` workflow builds and uploads Wrangler dry-run bundles. The separate `.github/workflows/deploy-workers.yml` workflow deploys both Workers using the repository Actions secret `CLOUDFLARE_API_TOKEN`; the token is never committed or printed in logs.

## Deploy

Deployment completed by GitHub Actions run [#2](https://github.com/IIPatel/learn-mcp/actions/runs/46043701703). Both validation jobs and both Wrangler deploy steps succeeded. Cloudflare reports the Wrangler version active at 100%, with the `NOTES` KV binding attached.

```bash
npm run deploy
```

Connect the deployed URL above to an MCP client and test tool selection using realistic requests such as:

- "Show me the latest notes."
- "Save a note titled Delivery follow-up with the details I provide."
- "Retrieve note <UUID>."
- "Delete note <UUID>." (Confirm the destructive action with the user before calling.)

## Design comparison

See [bad-tool-design.md](./bad-tool-design.md) for the intentionally ambiguous `do_stuff` example and the improved four-tool design.

## Security

- No secrets are required.
- The KV namespace is dedicated to this exercise.
- Do not reuse or modify the existing Etsy/ShineOn Workers or their resources.
