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

GitHub Actions run: https://github.com/IIPatel/learn-mcp/actions/runs/46118470115

Observed results from this run (do not interpret skipped steps as passes):

- **Passed:** TypeScript typecheck.
- **Passed:** all four Vitest tests.
- **Passed:** Wrangler Worker bundle dry-run.
- **Passed:** Cloudflare accepted the updated Worker upload for `learn-mcp-step-03`.
- **Passed:** live `tools/list` returned the expected four note tools.
- **Passed:** live `prompts/list` and `prompts/get`; the `summarize_notes` prompt was returned with the requested `weekly` tag instruction.
- **Failed:** live resource smoke test expected a newly created note to appear in `resources/list`, but it did not. The run stopped at this assertion before checking `resources/templates/list`, `resources/read`, tag filtering, and cleanup.
- **Skipped:** official MCP Inspector CLI checks and evidence upload, because the preceding live smoke-test step failed.

The run therefore confirms deployment and prompt protocol behavior, but it does **not** yet establish successful live resource enumeration/read or a complete Inspector verification. Investigate and correct the resource-list behavior/test expectation, then rerun live verification.

## Submission screenshot status

The Panaversity checklist requires two committed image files in this folder:

- `claude.png`: show a note attached as an MCP resource and a prompt being run in Claude, or use MCP Inspector as the documented fallback.
- `chatgpt.png`: show the same two capabilities in ChatGPT, or use MCP Inspector as the documented fallback.

The connected Claude and ChatGPT interfaces in this project expose the four note tools but do not expose MCP resource/prompt operations. Their tool-only interactions are not valid substitutes for the required resource attachment and prompt execution. No screenshot has yet been claimed or committed as satisfying this requirement. The CLI JSON protocol evidence, once generated successfully, is supplementary evidence and is not itself a screenshot.
