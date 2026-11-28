# Step 02: Designing Good Tools

**Deployed MCP URL:** `https://learn-mcp-step-02.ipatel-me.workers.dev/mcp`

**Done when:** the deployed MCP server exposes four clearly described, bounded tools; users can create, list, retrieve and delete their own exercise notes; missing/invalid records produce recoverable errors; and the complete create → list → get → delete flow is demonstrated in an MCP client.

## Four-part brief

- **Outcome:** Build a small Stockroom notes service that demonstrates good MCP tool design: one clear responsibility per tool, useful descriptions, bounded schemas, structured results and safe handling of missing records.
- **Context:** Stockroom needs an initial persistent capability before the later database-backed sales product. Follow this step's README, repository instructions and the MCP 2026-07-28 tool conventions.
- **Format:** TypeScript Worker in this folder, deployed at `/mcp`, backed by a dedicated Cloudflare KV namespace, with four tools and documented test instructions.
- **Constraints:** Keep the exercise isolated from the existing Etsy/ShineOn Workers and resources. Do not commit secrets. Treat `delete_note` as destructive and obtain user confirmation before invoking it. Document KV's eventual-consistency limitation; do not imply KV provides transactional database guarantees.

## Implementation

The Stockroom notes server defines four tools:

- `list_notes`: lists notes newest first; read-only annotation.
- `get_note`: retrieves a note by UUID; read-only annotation.
- `create_note`: validates and persists a title and body.
- `delete_note`: permanently deletes a note by UUID; destructive annotation.

Each tool has a specific description and bounded input schema. Missing IDs return recoverable tool errors rather than throwing an unhandled exception. Notes are stored in Cloudflare KV, not module memory.

## Pass/fail review contract

| Check | Current status | Evidence / remaining action |
|---|---|---|
| TypeScript typecheck | Passed | Step 02 CI job succeeded on commit `ed94b6e` (run [#15](https://github.com/IIPatel/learn-mcp/actions/runs/46102767771)). |
| Wrangler dry-run/build | Passed | Step 02 CI bundle job succeeded in run #15. |
| Deployment | Verified | Cloudflare reported the Worker version active at 100%. |
| KV binding | Verified | Dedicated namespace `learn-mcp-step-02-notes` is attached as `NOTES`. |
| Create → list → get | Not yet live-tested | Run the complete flow with a new note and verify returned IDs/content. |
| Missing-note and invalid-UUID handling | Code implemented; live test pending | Exercise missing UUID and malformed UUID cases in Inspector/client. |
| Delete confirmation | Client-side safety requirement | Ask for explicit user confirmation before calling `delete_note`; do not test destructive deletion without it. |
| Client interoperability | Not yet verified | Connect and exercise the server in ChatGPT; capture client evidence if required by this step's checklist. |

## Cloudflare KV

- Namespace: `learn-mcp-step-02-notes`
- Namespace ID: `a464509d0fa74d748219c41c98e011aa`
- Worker binding: `NOTES`
- Worker name: `learn-mcp-step-02`

KV is eventually consistent across locations; a newly written note may not be visible immediately in another region. This is acceptable for this introductory exercise, but a transactional database is preferable for later production requirements.

## Run and validate

From this directory:

```bash
npm install
npm run typecheck
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. Test create → list → get → delete → get again, including invalid UUID and missing-note cases. For the destructive delete test, first create a disposable note and confirm the deletion explicitly.

## Quality review (ChatGPT review of the current code)

| Area | Provisional score | Evidence and gap |
|---|---:|---|
| Correctness | 8.0/10 | CRUD handlers, validation and structured results are implemented. There is no automated Step 02 test suite yet, and the deployed CRUD sequence has not been exercised end to end. |
| Security and isolation | 8.5/10 | Dedicated KV namespace, UUID validation, bounded text inputs and destructive annotation are present. Authentication/tenant isolation are intentionally introduced in later steps; this exercise must not be presented as production multi-tenant storage. |
| Clarity | 9.0/10 | Tool names and descriptions are specific, and `bad-tool-design.md` contrasts the design with an intentionally ambiguous tool. Automated tests and a pagination strategy would improve maintainability as data grows. |

These are provisional scores. Do not claim Step 02 is fully complete until the checks above are run and any findings are resolved or explicitly recorded.

## Design comparison

See [bad-tool-design.md](./bad-tool-design.md) for the intentionally ambiguous `do_stuff` example and the improved four-tool design.

## Security and operational boundaries

- No secrets are required.
- The KV namespace is dedicated to this exercise.
- `delete_note` is irreversible; obtain explicit confirmation before calling it.
- KV listing currently reads the first returned page; the exercise is intended for a small notes set, not an unbounded production dataset.
- Do not reuse or modify the existing Etsy/ShineOn Workers or their resources.

## Lessons to carry forward

- Tool descriptions should tell the model when to use a tool and what it does.
- Input validation and recoverable errors are part of the tool contract, not just implementation details.
- Tool annotations communicate risk to clients but do not replace explicit confirmation for destructive actions.
- Eventual consistency and pagination limits must be stated honestly; a small exercise store is not a transactional system of record.
