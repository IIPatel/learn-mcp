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
