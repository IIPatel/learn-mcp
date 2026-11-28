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
| TypeScript typecheck | Passed | Latest Step 02 CI run succeeded on commit `1341992` (run [#32](https://github.com/IIPatel/learn-mcp/actions/runs/46111080965)). |
| Wrangler dry-run/build | Passed | Latest Step 02 CI run completed the Wrangler bundle successfully (run [#32](https://github.com/IIPatel/learn-mcp/actions/runs/46111080965)). |
| Deployment | Verified | Cloudflare reported the Worker version active at 100%. |
| KV binding | Verified | Dedicated namespace `learn-mcp-step-02-notes` is attached as `NOTES`. |
| Create → list → get | Passed | Live deployed smoke test verified structured create result, list visibility and exact retrieved content in run [#32](https://github.com/IIPatel/learn-mcp/actions/runs/46111080965). Disposable test note ID: `8e40d214-e17e-4daa-b60d-dfde83e7ef60`. |
| Missing-note and invalid-UUID handling | Passed in automated tests | Valid-but-missing UUID returns a recoverable tool error; malformed UUID and empty title are rejected at the schema boundary. Four Step 02 tests passed in run #32. |
| Delete confirmation | Pending explicit approval | Disposable live smoke note is retained. Obtain explicit approval before calling `delete_note`, then verify a subsequent `get_note` returns a not-found tool error. |
| Client interoperability | Pending | Exercise tool selection in ChatGPT and Claude, then commit `chatgpt.png` and `claude.png` showing the model selecting the appropriate notes tools. |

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

These scores remain provisional. The automated and deployed read/write checks now pass. Do not claim Step 02 is fully complete until the disposable-note deletion is explicitly approved and verified, and ChatGPT/Claude tool-selection evidence is captured.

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
