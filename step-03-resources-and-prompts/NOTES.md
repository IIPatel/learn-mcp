# Step 03 — Resources and Prompts

Live MCP endpoint: https://learn-mcp-step-03.ipatel-me.workers.dev/mcp

## What this step adds

This Worker is an isolated extension of Step 02. It retains the four notes tools, adds a note://{id} resource template, and adds the user-selected summarize_notes prompt. It uses its own KV namespace, learn-mcp-step-03-notes, so Steps 01 and 02 are not changed.

## Three MCP primitives and control

| Primitive | Who decides to use it? | Stockroom example |
| --- | --- | --- |
| Tool | Model | Create, list, retrieve or delete a note |
| Resource | Host application or user | Attach a note by its note://{id} URI |
| Prompt | User | Choose summarize_notes and optionally supply a tag |

A resource is read-only context at a stable URI. A prompt is a server-authored message template that the user explicitly chooses. Prompts remain part of MCP, but reusable procedures are increasingly better shipped as skills: the model can load a skill when relevant instead of requiring a user to invoke a prompt manually.

## Resource design

- Resource template: note://{id}.
- resources/list enumerates current notes through the template's list callback.
- resources/templates/list advertises the URI template.
- resources/read returns the note as Markdown text, including title, body, tags and timestamps.
- Missing or malformed note IDs produce a clear read error.
- Notes remain readable through the existing get_note tool as well.

## Prompt design

- Prompt name: summarize_notes.
- Optional argument: tag, an exact case-insensitive tag.
- The prompt tells the model to discover notes with list_notes, then read the relevant note:// resources or use get_note.
- The prompt asks for an evidence-grounded summary and prohibits inventing missing details.

Step 02 notes did not have tag metadata. Step 03 therefore adds an optional tags array to new notes and an optional exact-tag filter to list_notes. Existing records without tags remain valid and are treated as untagged. Tags are normalized to lowercase and capped at ten entries of 40 characters each.

## Notifications and stateless handler boundary

The Worker creates one createMcpHandler instance at module scope. Successful note creation and deletion call handler.notify.resourcesChanged(). This emits notifications/resources/list_changed to matching open subscriptions/listen streams that requested resource-list-change notifications.

The handler's notification registry is isolate-local. A notification cannot reach a stream owned by another handler instance or another Worker isolate, and a notification is a no-op when no matching stream is open. That limitation is acceptable for this exercise: the persistent KV data is authoritative, clients can refresh resources/list, and the notification demonstrates the protocol mechanism without introducing Durable Objects or cross-isolate coordination.

## Feature classification

- create_note, list_notes, get_note, delete_note: tools, because the model invokes explicit operations.
- note://{id}: resource template, because it exposes user-selectable read-only context.
- summarize_notes: prompt, because a person chooses the reusable starting instruction.
- Resource-list change notification: protocol notification, not a fourth primitive.

No feature needs to move for this step. The prompt is intentionally small; step 10's MCP-served skills are the more suitable mechanism for reusable procedures.

## Validation

Automated validation is run by GitHub Actions:
- TypeScript / Wrangler type generation and typecheck
- Vitest tests for tools, tag filtering, resource listing, template discovery, resource reading, and prompt listing/retrieval
- Wrangler dry-run bundle
- Post-deployment MCP smoke test for the same live protocol operations and test-note cleanup

Client screenshots and final live test results will be added after Claude and ChatGPT / MCP Inspector verification. Do not treat a successful bundle or deployment as proof of end-to-end client support.

## Deployment isolation

- Worker: learn-mcp-step-03
- KV binding: NOTES
- KV namespace: learn-mcp-step-03-notes
- Existing Step 01 and Step 02 Workers and namespaces are not modified.


## Live verification record — 2026-11-28

**Successful end-to-end GitHub Actions run:** https://github.com/IIPatel/learn-mcp/actions/runs/46119408136

Observed results from the successful run:

- **Passed:** TypeScript / Wrangler type generation and typecheck.
- **Passed:** all four Vitest tests.
- **Passed:** Wrangler Worker bundle dry-run.
- **Passed:** Cloudflare accepted the updated Worker upload for `learn-mcp-step-03`.
- **Passed:** live `tools/list` returned the expected four note tools.
- **Passed:** live `prompts/list` and `prompts/get`, including the `weekly` tag argument.
- **Passed:** live `resources/list` enumerated the test note.
- **Passed:** live `resources/templates/list` advertised `note://{id}`.
- **Passed:** live `resources/read` returned the note body.
- **Passed:** exact tag filtering included the test note.
- **Passed:** cleanup deleted the disposable note and a subsequent `get_note` confirmed it was absent.
- **Passed:** the official MCP Inspector CLI independently checked `resources/list`, `resources/read`, `prompts/list`, and `prompts/get` against the deployed endpoint.
- **Passed:** the official MCP Inspector web UI was opened in a headless Chromium browser. The resource was selected and read in the Resources screen; `summarize_notes` was selected, given `tag=bootcamp`, and run in the Prompts screen.
- **Passed:** two genuine Inspector UI captures were saved under the required filenames and committed to this branch.

### Consistency note

The first immediate post-create resource-list assertion failed. The resource template itself followed the official MCP SDK registration contract. The note index is read from Cloudflare Workers KV, whose list visibility is eventually consistent across edge locations. The live smoke test now polls the actual `resources/list` operation for up to 70 seconds before declaring failure; it does not replace or bypass the MCP resource operation. The successful run above passed enumeration, template discovery, reading, filtering, and cleanup.

The Inspector CLI JSON responses are also uploaded as supplementary protocol evidence; they are not presented as screenshots.

## Submission screenshot status

<badge>Committed</badge>

The Panaversity checklist requires these exact files in this folder:

- `claude.png`
- `chatgpt.png`

Both are genuine screenshots of the official MCP Inspector web UI (Inspector fallback for both client slots), not fabricated Claude or ChatGPT interfaces. Each file contains two unaltered Inspector browser captures arranged side by side:

1. Resources screen: the `MCP Bootcamp Step 03` note is selected and its `note://` URI and returned Markdown content are visible.
2. Prompts screen: `summarize_notes` is selected, the `bootcamp` tag argument is supplied, and the returned prompt message is visible.

The two files reverse the panel order so each required filename has a distinct image while demonstrating both required MCP primitives. Claude and ChatGPT connected interfaces in this project expose the four note tools but not the resource/prompt operations; these screenshots therefore use the documented MCP Inspector fallback rather than implying those client UIs support the missing operations.

Screenshot commit: https://github.com/IIPatel/learn-mcp/commit/903b2fb5546b72d6cf9b4ef51416aa0061136142

- Screenshot artifact: https://github.com/IIPatel/learn-mcp/actions/runs/46119408136/artifacts/15253196359
- Inspector protocol evidence artifact: https://github.com/IIPatel/learn-mcp/actions/runs/46119408136/artifacts/15253032173

Step 03 remains on its working branch. It has not been promoted to `main` or tagged `step-03-done` by this work.
