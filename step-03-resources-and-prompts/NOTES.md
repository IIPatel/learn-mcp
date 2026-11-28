**Deployed MCP URL:** https://learn-mcp-step-03.ipatel-me.workers.dev/mcp

# Step 03: Resources and Prompts

**Status:** Implemented and live-verified on the Step 03 working branch. Not yet promoted to fork `main`, tagged `step-03-done`, or submitted.

**Method:** This record follows the [Panaversity AI Method](../docs/panaversity-ai-method.md): define the problem, document the environment, state the four-part brief, record review/iteration and evidence, then leave final approval and promotion explicit.

**Done when:** the isolated Step 03 Worker retains the four Step 02 note tools, exposes every saved note as a readable `note://{id}` MCP resource, advertises the resource template, provides the optional-tag `summarize_notes` prompt, sends resource-list-change notifications through its handler, passes automated and deployed protocol checks, and has the required `claude.png` and `chatgpt.png` evidence committed with any client limitations stated honestly.

## 1. Understand and define the problem

### Stockroom's ask

Sales representatives need to attach a saved account note to a chat as read-only context. Managers also want a reusable way to ask for a summary of notes, optionally limited to a tag. These are distinct MCP primitives: the host application/user chooses resources, the user chooses prompts, and the model chooses tools.

### Scope

**In scope**
- Preserve the four Step 02 note tools: `create_note`, `list_notes`, `get_note`, and `delete_note`.
- Publish each stored note as a resource at `note://{id}`.
- Advertise the `note://{id}` resource template and support `resources/list`, `resources/templates/list`, and `resources/read`.
- Add `summarize_notes` with an optional exact, case-insensitive `tag` argument.
- Add optional note tags while remaining compatible with Step 02 records that have no `tags` field.
- Notify open, matching handler streams after successful note creation/deletion.
- Verify the deployed endpoint and use MCP Inspector as the documented fallback when client UIs do not expose resources/prompts.

**Out of scope**
- Authentication, authorization, tenant isolation, multi-tenant data separation, a transactional database, durable cross-isolate notification delivery, and a general-purpose prompt/skill framework. Later bootcamp steps introduce the relevant production capabilities. This Worker is an exercise service, not a production-ready multi-tenant notes product.
- Editing the bootcamp's own Step 03 README or upstream files.

### Source of truth

- [Step 03 README and submission checklist](./README.md).
- [Panaversity AI Method](../docs/panaversity-ai-method.md), especially its five steps, four-part brief, end-of-step prompt and pre-tag checklist.
- [MCP Resources specification](https://modelcontextprotocol.io/specification/2026-07-28/server/resources).
- [MCP Prompts specification](https://modelcontextprotocol.io/specification/2026-07-28/server/prompts).
- [MCP Tools specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools).
- Repository instructions and the Cloudflare Agents SDK handler contract.

The Step 03 README already links to the Panaversity AI Method under **Build it with Claude Code**. That bootcamp README is upstream-owned and is intentionally left unchanged; this NOTES file records how its method was adapted to the approved ChatGPT/GitHub/Cloudflare workflow.

## 2. Set up the environment

### Working environment and workflow adaptation

The bootcamp's standard instructions describe Claude Code in a local clone, with GitHub Desktop used for human-reviewed commits. This project uses the user-authorized ChatGPT + GitHub + Cloudflare connected workflow instead. The difference is documented rather than represented as Claude Code use.

- Repository: [IIPatel/learn-mcp](https://github.com/IIPatel/learn-mcp).
- Working branch: `bootcamp/step-03-resources-and-prompts`.
- Worker: `learn-mcp-step-03`.
- Live endpoint: `https://learn-mcp-step-03.ipatel-me.workers.dev/mcp`.
- Storage: dedicated Cloudflare KV namespace `learn-mcp-step-03-notes`, bound as `NOTES`.
- The Step 01 and Step 02 Workers and KV namespaces remain separate and were not intentionally modified by Step 03.
- Repository writes were authorized by the user. Changes were made on the Step 03 working branch; no promotion to `main`, final tag, or upstream pull request was made.
- No secret values are documented in this file or intentionally added to source. Deployment credentials are supplied to GitHub Actions as a repository secret, not stored in source; the complete final diff still needs a human secret-hygiene review before promotion.
- User test data is used; no real customer records are in scope.

### Human-in-the-loop boundary

The user authorized repository writes and asked for the technical work to be performed through GitHub. The automation created commits on the working branch. The user has not yet approved promotion to `main` or the `step-03-done` tag. A commit is not the same as final human acceptance or release.

## 3. Four-part brief

- **Outcome:** Extend the deployed Step 02 notes service with MCP resources and a prompt. Done means resource enumeration, template discovery, resource reading, prompt discovery/retrieval, tag filtering, notification behavior and the Step 03 submission evidence are all checked against the deployed endpoint.
- **Context:** Stockroom representatives want to attach notes as context, while managers want a repeatable summary request. Follow the Step 03 README, repository instructions, MCP 2026-07-28 specifications and Cloudflare's current MCP handler contract. Keep the service isolated from prior Workers.
- **Format:** TypeScript Cloudflare Worker in `step-03-resources-and-prompts/`, stateless MCP JSON endpoint at `/mcp`, dedicated KV namespace, Vitest coverage, post-deployment protocol smoke test, official MCP Inspector CLI/UI evidence, operational NOTES and the two required PNG filenames.
- **Constraints:** Keep the existing tools working; make tags optional and backward-compatible; bound and normalize tag inputs; resource reads are read-only; do not imply authentication or tenant isolation; do not commit secrets; do not modify upstream README or other steps; use the official Inspector fallback without presenting it as a Claude/ChatGPT client screenshot; do not promote or tag without the user's explicit go-ahead.

### Acceptance contract

Pass/fail checks decide acceptance; grades never override a failed test.

| Check | Required evidence |
|---|---|
| Type safety and build | TypeScript/Wrangler typecheck and Wrangler dry-run pass |
| Automated behavior | Tests cover tools, tag filtering, resource listing/template/read and prompt list/get |
| Live tools | Deployed `tools/list` exposes the four note tools |
| Live resources | `resources/list` enumerates the fixture; `resources/templates/list` advertises `note://{id}`; `resources/read` returns the exact note content |
| Live prompt | `prompts/list` and `prompts/get` return `summarize_notes`, including optional tag behavior |
| Data behavior | Exact tag filter works; disposable fixture is deleted and absence is verified |
| Notifications | Create/delete call the handler's resource-list-change notification API; stream/isolate boundary is documented |
| Client evidence | Exact `claude.png` and `chatgpt.png` filenames exist; any Inspector fallback is disclosed |
| Hygiene | No secrets; Step 03 remains isolated; NOTES begins with the deployed URL |
| Finalization | User reviews and approves the branch; only then promote, tag and submit as directed |

## 4. Implementation

### Runtime and storage

- TypeScript Worker using Cloudflare Agents SDK `createMcpHandler` and MCP SDK v2.
- Worker name: `learn-mcp-step-03`.
- Dedicated KV binding: `NOTES`, namespace `learn-mcp-step-03-notes`.
- Note records contain UUID, title, body, optional tags, `createdAt` and `updatedAt`.
- Existing Step 02 records without tags remain valid and are treated as untagged.
- Tags are trimmed, lowercased, de-duplicated and limited to ten entries, each 1–40 characters.
- `list_notes` supports a bounded limit and optional exact tag filter.
- Note listing reads the first KV list page; it is suitable for this small exercise dataset, not an unbounded production store.

### MCP tools retained

| Tool | Responsibility | Annotation / behavior |
|---|---|---|
| `list_notes` | List notes newest first; optional exact tag filter | Read-only |
| `get_note` | Retrieve one note by UUID | Read-only; recoverable not-found error |
| `create_note` | Validate and persist title/body/tags | Returns created note and ID |
| `delete_note` | Permanently delete one note by UUID | Destructive hint; recoverable not-found error |

### Resource implementation

- Resource template: `note://{id}`.
- `resources/list` enumerates saved notes through the template list callback.
- `resources/templates/list` advertises the URI template.
- `resources/read` validates the UUID, fetches the note and returns Markdown with title, body, tags and timestamps.
- Invalid IDs and missing notes produce clear read errors.
- The same content remains available through `get_note`; the resource is the user/host-selected, read-only context path.

### Prompt implementation

- Prompt name: `summarize_notes`.
- Optional argument: `tag`, exact and case-insensitive for note filtering.
- The prompt directs the model to discover matching notes with `list_notes`, then read the relevant `note://` resources or use `get_note`.
- It requests an evidence-grounded summary, grouping related points and distinguishing facts from suggested follow-ups; it tells the model not to invent missing details and to say when no matching notes exist.

### Notifications and stateless handler boundary

The Worker keeps one `createMcpHandler` instance at module scope and creates a fresh MCP server per request. Successful note creation and deletion call `handler.notify.resourcesChanged()`.

The notification registry is isolate-local. A notification can reach only matching open subscriptions/listen streams associated with that handler; it cannot reach a stream owned by another handler instance or Worker isolate. With no matching stream open, the notification is effectively a no-op. That is acceptable for this exercise: KV remains authoritative and clients can refresh `resources/list`. Durable Objects or cross-isolate coordination are intentionally out of scope.

## 5. Feature classification: tool, resource or prompt?

- `create_note`, `list_notes`, `get_note`, `delete_note`: **tools**. The model invokes bounded operations to create, discover, retrieve or delete records.
- `note://{id}`: **resource template**. It exposes read-only information that the host application/user can deliberately attach as context.
- `summarize_notes`: **prompt**. A person chooses a reusable starting instruction and may supply a tag.
- `notifications/resources/list_changed`: **protocol notification**, not a fourth MCP primitive.

No feature needs to move for this step. Prompts remain part of MCP but are less commonly used for reusable procedures today; the bootcamp's Step 10 MCP-served skills are a better fit for reusable know-how because the model can load relevant skills when needed rather than relying on a person to invoke a prompt manually. A prompt is still useful here as a small demonstration of the protocol primitive.

## 6. Run and validate

From this directory in a local development environment:

```bash
npm install
npm run typecheck
npm test
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. The deployed smoke test is run by the Step 03 GitHub Actions workflow. Do not treat a successful typecheck, dry-run or deployment by itself as proof of live protocol behavior or client support.

### Pass/fail results

| Check | Result | Evidence |
|---|---|---|
| TypeScript / Wrangler type generation and typecheck | **Passed** | Successful final end-to-end workflow run [#46128915524](https://github.com/IIPatel/learn-mcp/actions/runs/46128915524) |
| Five Vitest tests | **Passed** | Same run; includes tag normalization, legacy-record compatibility and hostile-tag prompt encoding |
| Wrangler Worker bundle dry-run | **Passed** | Same run |
| Cloudflare Worker upload | **Passed** | Same run; Worker `learn-mcp-step-03` |
| Live `tools/list` | **Passed** | Four expected note tools returned |
| Live `prompts/list` and `prompts/get` | **Passed** | Prompt and `weekly` tag argument verified |
| Live `resources/list` | **Passed** | Test note enumerated |
| Live `resources/templates/list` | **Passed** | `note://{id}` advertised |
| Live `resources/read` | **Passed** | Note body returned |
| Exact tag filtering | **Passed** | Fixture included for matching tag |
| Cleanup | **Passed** | Disposable note deleted; subsequent `get_note` confirmed absence |
| Official Inspector CLI | **Passed** | Independent resource list/read and prompt list/get checks against deployed endpoint |
| Official Inspector web UI | **Passed** | Browser selected/read the note and selected/ran `summarize_notes` with `tag=bootcamp` |
| Required screenshot files | **Committed** | Exact `claude.png` and `chatgpt.png` paths exist on this branch; details below |

**Final run record:** [GitHub Actions run 46128915524](https://github.com/IIPatel/learn-mcp/actions/runs/46128915524), successful against code commit `6ecd60af70d1ee8371c18184a1fc1c7763533526`.

### Consistency issue found and resolved

The first immediate post-create resource-list assertion failed because the new KV record was not yet visible in the list operation. The resource template followed the MCP SDK registration contract. The deployed smoke test was changed to poll the actual `resources/list` operation for up to 70 seconds before failing; it does not bypass the protocol operation or fake a result. The successful run subsequently passed enumeration, template discovery, reading, filtering and cleanup. KV list visibility is eventually consistent across edge locations, so callers should not assume an immediate cross-location read-after-write guarantee.

### Official MCP Inspector evidence

- CLI protocol output was captured as supplementary JSON evidence. JSON output is not represented as a screenshot.
- The official Inspector web UI was opened in headless Chromium against the deployed endpoint.
- The Resources screen selected the `MCP Bootcamp Step 03` note and displayed its URI and returned Markdown content.
- The Prompts screen selected `summarize_notes`, supplied `tag=bootcamp`, ran the prompt and displayed its returned message.

Artifacts:
- [Inspector screenshot artifact](https://github.com/IIPatel/learn-mcp/actions/runs/46119408136/artifacts/15253196359)
- [Inspector protocol evidence artifact](https://github.com/IIPatel/learn-mcp/actions/runs/46119408136/artifacts/15253032173)

## 7. Client interoperability and screenshot evidence

The Step 03 README asks for `claude.png` and `chatgpt.png`, showing a note attached as a resource and a prompt being run in Claude and ChatGPT **or the MCP Inspector**.

Both connected Claude and ChatGPT interfaces in this environment expose the four note tools but do not expose the MCP Resources/Prompts primitives. Tool-only calls are not equivalent to attaching a resource or running a prompt, so they are not presented as such.

The two required PNGs are genuine captures of the official MCP Inspector web UI, using the README's stated fallback. Each image contains the Resources and Prompts states, with the panel order reversed between filenames. They are not fabricated Claude or ChatGPT UI screenshots.

- [claude.png](./claude.png)
- [chatgpt.png](./chatgpt.png)
- Screenshot commit: [903b2fb5546b72d6cf9b4ef51416aa0061136142](https://github.com/IIPatel/learn-mcp/commit/903b2fb5546b72d6cf9b4ef51416aa0061136142).

## 8. Quality review and iteration record

### Evidence-based self-review

The Panaversity method distinguishes grades from pass/fail checks. These scores are a documented self-review of the implementation and evidence; they are not a second-AI review or an official Panaversity grade.

| Area | Score | Evidence and remaining boundary |
|---|---:|---|
| Correctness | 9.5/10 | Typecheck, five tests, dry-run, deployed tool/resource/prompt checks, tag filtering, cleanup and Inspector operations passed. Tests cover tag normalization, legacy notes without tags and JSON-safe prompt tag interpolation. KV eventual consistency is documented and handled by polling in the smoke test. |
| Security and tenant isolation | 9.0/10 | Dedicated exercise namespace, bounded schemas, UUID validation, read-only resource path, destructive annotation and no committed secrets. Authentication and tenant isolation are deliberately not implemented until later bootcamp steps; this is not production multi-tenant security. |
| Clarity | 9.5/10 | Explicit primitive ownership, feature classification, bounded inputs, operational boundaries, tests and client limitations are recorded here. |

The security score remains below the method's 9.5 target because this step intentionally has no authentication or tenant isolation. That is a scope boundary, not a claim that this Worker is safe for production data. A failed security check would block release; no production release is being claimed here.

### Iteration / issues corrected

1. The first live resource-list assertion failed immediately after creating a note. Investigation identified KV list visibility timing; the smoke test now polls the actual resource list for up to 70 seconds. The final live run passed.
2. The first browser capture attempt targeted hidden radio inputs. The automation was corrected to use the Inspector's visible tab labels.
3. The next capture attempt found the URI in both the list and preview areas. The assertion was scoped to the resource preview panel.
4. The workflow was made idempotent so already-committed screenshots are preserved instead of causing an empty Git commit on rerun.
5. Corrected the `.dev.vars.example` Step 02/Step 03 label and pinned the Inspector CLI to version `2.17.0`.
6. Hardened the summary prompt: tag arguments are JSON-encoded and treated as untrusted data; note titles and bodies are explicitly treated as untrusted source content. The regression test exercises quote/newline input, and the live-smoke and Inspector capture assertions were updated to the revised prompt wording.
7. Tightened CI permissions: validation receives `contents: read`; only the deployment/evidence job receives `contents: write`. The Cloudflare token is scoped to the credential-check and upload steps. The deployment checkout does not persist Git credentials; the GitHub write token is exposed only to the screenshot-push step.

These were evidence-driven implementation/test and security corrections. The final run above passed typecheck, all five tests, Worker deployment, live protocol smoke checks, Inspector CLI and genuine Inspector UI evidence capture.

### Independent review

A separate Codex review was requested on fork-internal PR [#3](https://github.com/IIPatel/learn-mcp/pull/3), against code commit `6ecd60af70d1ee8371c18184a1fc1c7763533526`. At this NOTES revision, GitHub's Codex review bot reports **running**; no completed findings or clean-review result has been returned. The reviewer was explicitly asked to ignore the self-review scores in this file. Do not mark the independent review complete until Codex posts its result and any valid findings are addressed. PR #3 is for review only and must not be merged.

### What could not be verified

- The book lessons in the Step 03 README were not independently confirmed as studied by the learner.
- A human owner review/acceptance of the final branch diff has not been recorded.
- The Codex independent review is still running; its final result is not yet available.
- Claude and ChatGPT's current connected interfaces do not expose resource/prompt operations in this integration, so their UI behavior for those primitives cannot be demonstrated here; the documented Inspector fallback was used.
- The final human decision to promote/tag/submit remains outstanding.

## 9. Environment, security and deployment isolation

- Worker: `learn-mcp-step-03`.
- KV binding: `NOTES`.
- KV namespace: `learn-mcp-step-03-notes`.
- The Step 01 and Step 02 Workers and their namespaces are separate.
- No authentication, authorization or tenant isolation is implemented at this step; do not store real customer data in this exercise service.
- No secrets are committed. `.dev.vars.example` is a placeholder; real credentials belong in protected GitHub Actions secrets or local ignored secret files.
- `delete_note` is irreversible. Its destructive annotation informs the client but does not replace explicit human approval before deleting a real note.
- KV listing reads the first returned page and is eventually consistent. This small exercise does not claim transactional or unbounded listing guarantees.
- Resource-change notifications are limited to open streams on the same handler/isolate.

## 10. Lessons to carry forward

- Keep the three MCP primitives distinct: model-selected tools, host/user-selected resources and user-selected prompts.
- A resource template and a resource instance are different protocol concepts; test `resources/templates/list`, `resources/list` and `resources/read` separately.
- Verify the deployed protocol independently of local unit tests and deployment success.
- KV eventual consistency must be reflected in smoke-test timing and product expectations; don't mistake a transient empty list for a broken resource handler.
- Notifications are not durable broadcasts. Understand the lifetime and locality of the handler that owns the stream.
- Prompts are useful as a protocol feature, but reusable procedures often fit skills better; don't turn every workflow into a prompt.
- Client support varies. Use the README's Inspector fallback and label it honestly; never substitute tool calls for a resource attachment or prompt invocation.
- Preserve the upstream step README and document workflow adaptations in NOTES instead.
- Keep pass/fail evidence, quality grades, screenshots and release approval separate.
- A working branch commit is not the same as a final promotion, tag or bootcamp submission.

## 11. Submission and finalization checklist

| Panaversity Step 03 checklist item | Status / evidence |
|---|---|
| Fork synced with bootcamp repo | Latest upstream commit `b7dc8bbd0ef542027f9f2da8886d7ff7bf929683` merged into the Step 03 working branch by merge commit `f3ff3b8afb609f842a32d0ec4cde42df0721b159`; comparison confirms the branch is zero commits behind upstream. Fork `main` remains unchanged until promotion. |
| Step code in `step-03-resources-and-prompts/` and pushed to fork | Present on `bootcamp/step-03-resources-and-prompts` |
| No secrets committed | Reviewed all 14 changed files; no literal secret values found and no `.dev.vars` file is present. Cloudflare credentials use a protected Actions secret scoped to two steps; the GitHub write token is scoped to the screenshot-push step and checkout credentials are not persisted. Final owner review remains required. |
| Deployed server and working `/mcp` URL | Passed; URL at top of this file |
| Works in claude.ai or Claude Desktop | Four tools are exposed in the connected integration; resource/prompt UI capability is not exposed here |
| ChatGPT behavior recorded if resource/prompt UI unsupported | Recorded above; tools exposed, resource/prompt primitives not exposed |
| Exact screenshot filenames | Both committed; Inspector fallback disclosed |
| NOTES starts with live URL | Satisfied |
| `step-03-done` tag pushed | **Not done — requires final approval and promotion** |
| One-time bootcamp submission form updated | **Not done — wait until intended submission checkpoint** |

### Final decision boundary

This branch contains implementation and technical evidence, but the step is not declared fully finalized under the Panaversity method. Before tagging, the user should review the complete diff, wait for the Codex review to finish and address any valid findings, accept the disclosed client/UI fallback and no-auth/no-tenant-isolation scope boundary, and explicitly authorize promotion to fork `main`. Only then should the immutable `step-03-done` tag be created and the one-time submission form updated.

## References

- [Step 03 README](./README.md).
- [Panaversity AI Method](../docs/panaversity-ai-method.md).
- [MCP Resources](https://modelcontextprotocol.io/specification/2026-07-28/server/resources).
- [MCP Prompts](https://modelcontextprotocol.io/specification/2026-07-28/server/prompts).
- [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools).
- [Step 02 notes](../step-02-tool-design/NOTES.md) for the inherited notes-tool design.

---
