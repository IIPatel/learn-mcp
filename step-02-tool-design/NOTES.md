# Step 02: Designing Good Tools

**Deployed MCP URL:** `https://learn-mcp-step-02.ipatel-me.workers.dev/mcp`

**Status:** Complete and individually promoted to fork `main`.

**Done when:** the deployed MCP server exposes four clearly described, bounded tools; users can create, list, retrieve and delete exercise notes; invalid/missing records produce recoverable errors; and tool selection is demonstrated in both ChatGPT and Claude.

## Four-part brief

- **Outcome:** Build a small Stockroom notes service demonstrating good MCP tool design: one clear responsibility per tool, useful descriptions, bounded schemas, structured results and safe handling of missing records.
- **Context:** Stockroom needs an initial persistent capability before the later database-backed sales product. Follow this step's README, repository instructions and MCP 2026-07-28 tool conventions.
- **Format:** TypeScript Worker in this folder, deployed at `/mcp`, backed by a dedicated Cloudflare KV namespace, with four tools and documented test instructions.
- **Constraints:** Keep the exercise isolated from the existing Etsy/ShineOn Workers and resources. Do not commit secrets. Treat `delete_note` as destructive and obtain explicit user confirmation before invoking it. Document KV eventual consistency; do not imply transactional database guarantees.

## Implementation

The Stockroom notes server defines four tools:

- `list_notes`: lists notes newest first; read-only annotation.
- `get_note`: retrieves a note by UUID; read-only annotation.
- `create_note`: validates and persists a title and body.
- `delete_note`: permanently deletes a note by UUID; destructive annotation.

Each tool has a specific description and bounded input schema. Missing IDs return recoverable tool errors rather than unhandled exceptions. Notes are stored in Cloudflare KV, not module memory.

## Pass/fail review

| Check | Status | Evidence |
|---|---|---|
| TypeScript typecheck | Passed | Step 02 CI run [#36](https://github.com/IIPatel/learn-mcp/actions/runs/46115163445). |
| Automated tests | Passed | Four Vitest tests passed in run [#36](https://github.com/IIPatel/learn-mcp/actions/runs/46115163445). |
| Wrangler dry-run/build | Passed | Exact Worker bundle produced; `NOTES` KV binding resolved in run [#36](https://github.com/IIPatel/learn-mcp/actions/runs/46115163445). |
| Deployment | Passed | Workflow [#25](https://github.com/IIPatel/learn-mcp/actions/runs/46115158940) successfully deployed both isolated Workers, including Step 02. |
| KV binding | Verified | Dedicated namespace `learn-mcp-step-02-notes`, ID `a464509d0fa74d748219c41c98e011aa`, bound as `NOTES`. |
| Tool discovery and safety annotations | Passed | Live smoke test in run [#36](https://github.com/IIPatel/learn-mcp/actions/runs/46115163445) verified all four names, `delete_note.destructiveHint`, and `list_notes.readOnlyHint`. |
| Create → list → get | Passed | Live deployed smoke test created a disposable fixture, found it in the list, and verified its exact persisted title/body in run [#36](https://github.com/IIPatel/learn-mcp/actions/runs/46115163445). |
| Delete → get not-found | Passed | The explicitly approved disposable note `8e40d214-e17e-4daa-b60d-dfde83e7ef60` was deleted through `delete_note`; subsequent `get_note` returned the expected recoverable not-found result. Run [#36](https://github.com/IIPatel/learn-mcp/actions/runs/46115163445) independently reconfirmed the absence. A direct Cloudflare KV lookup also returned HTTP 404 / key not found. |
| Smoke-test cleanup | Passed | The generated fixture in run #36 was deleted and its absence verified through `get_note`. |
| ChatGPT interoperability | Passed | Three genuine screenshots committed: `chatgpt-2-1.png`, `chatgpt-2-2.png`, `chatgpt-2-3.png`. They show tool discovery, list/create/get operations, exact retrieved content, and no deletion in the client demonstration. Canonical `chatgpt.png` is included as the primary evidence image. |
| Claude interoperability | Passed | Four genuine screenshots committed: `claude-2-1.png` through `claude-2-4.png`. They show discovery, actual MCP integration calls, note creation, and exact retrieved content. Canonical `claude.png` is included as the primary evidence image. |

## Evidence notes

The ChatGPT-created note ID shown in the screenshots is `1d2cd74f-f727-463a-acbc-64f90fe49b7c`. Claude's separately created note ID is `74fb70f9-3dab-48b3-a49e-657405421753`. The screenshots are client-side interoperability evidence, not substitutes for the independent CI/live smoke test.

The original disposable note was deleted only after explicit user approval. The smoke test is idempotent with respect to that already-absent record: it checks the expected not-found result and does not attempt a second deletion.

## Cloudflare KV

- Namespace: `learn-mcp-step-02-notes`
- Namespace ID: `a464509d0fa74d748219c41c98e011aa`
- Worker binding: `NOTES`
- Worker name: `learn-mcp-step-02`

KV is eventually consistent across locations; a newly written note may not be visible immediately in another region. Listing reads the first returned page and is suitable for this small exercise, not an unbounded production dataset.

## Quality review

| Area | Review | Remaining boundary |
|---|---|---|
| Correctness | Strong — CRUD handlers, validation, structured results, four automated tests and deployed live CRUD verification pass. | KV eventual consistency remains an explicit storage characteristic. |
| Security and isolation | Appropriate for the exercise — dedicated KV namespace, UUID validation, bounded text inputs, safety annotations and explicit destructive-action confirmation. | Authentication and tenant isolation are intentionally later-step concerns; do not present this as production multi-tenant storage. |
| Clarity | Strong — specific tool names/descriptions and a bad-versus-good design comparison are included. | Pagination is intentionally limited to the first KV list page. |

## Run and validate

From this directory:

```bash
npm install
npm run typecheck
npm test
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. The deployed smoke test is available with `npm run test:remote`. It verifies tool discovery/annotations, the approved note's not-found state, and create → list → get → delete → get for a generated disposable fixture.

## Design comparison

See [bad-tool-design.md](./bad-tool-design.md) for the intentionally ambiguous `do_stuff` example and the improved four-tool design.

## Security and operational boundaries

- No secrets are committed; `.dev.vars.example` is a placeholder only.
- The KV namespace is dedicated to this exercise.
- `delete_note` is irreversible; obtain explicit confirmation before calling it.
- Authentication/tenant isolation are not implemented at this step.
- KV listing currently reads the first returned page.
- Do not reuse or modify the existing Etsy/ShineOn Workers or their resources.

## Lessons to carry forward

- Tool descriptions should tell the model when to use a tool and what it does.
- Input validation and recoverable errors are part of the tool contract, not just implementation details.
- Tool annotations communicate risk to clients but do not replace explicit confirmation for destructive actions.
- Eventual consistency and pagination limits must be stated honestly; a small exercise store is not a transactional system of record.
