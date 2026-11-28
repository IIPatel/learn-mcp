# Step 01: Hello World

**Deployed MCP URL:** `https://learn-mcp-step-01.ipatel-me.workers.dev/mcp`

**Done when:** the deployed `/mcp` endpoint exposes `greet` and `get_time`, both tools pass automated and live MCP-client checks, and the model demonstrably calls `greet` from Claude and ChatGPT with screenshots committed here as `claude.png` and `chatgpt.png`.

## Four-part brief

- **Outcome:** Deliver a minimal, stateless remote MCP server with two useful tools, deployed on Cloudflare Workers. Done means both tools work in the live server and both required client demonstrations are captured.
- **Context:** Stockroom needs proof that customers can reach a remote MCP server from Claude and ChatGPT before investing in a larger product. Follow the bootcamp's Step 01 README, the repository's `AGENTS.md`, the MCP 2026-07-28 specification and Cloudflare's current `createMcpHandler` guidance.
- **Format:** TypeScript Worker in this folder, served at `/mcp`; automated Workers Vitest tests; a live endpoint; this operational record; and the two client screenshots in this folder.
- **Constraints:** Keep the handler at module scope but create a fresh MCP server per request. Do not retain request data in module state. No authentication or persistent storage is in scope. Never commit secrets. Keep the existing Etsy/ShineOn Workers untouched. ChatGPT/GitHub/Cloudflare integrations are the chosen coding workflow instead of the Claude Code/local-clone workflow described by the bootcamp.

## Implementation

- TypeScript Worker using Cloudflare Agents SDK `createMcpHandler` and MCP SDK v2.
- The handler is created once at module scope; `createServer()` constructs a fresh server for each request.
- `greet` requires a trimmed, non-empty name (1–100 characters).
- `get_time` accepts an optional IANA timezone and defaults to UTC. Invalid timezone names return a useful tool error.
- Stateless JSON response mode is enabled.
- No per-request state is stored in module scope.

## Pass/fail review contract

| Check | Current status | Evidence / remaining action |
|---|---|---|
| TypeScript typecheck | Passed | Step 01 CI job succeeded on commit `ed94b6e` (run [#15](https://github.com/IIPatel/learn-mcp/actions/runs/46102767771)). |
| Automated `greet` isolation | Passed | Workers Vitest test sends 20 concurrent calls with distinct names; run #14 and #15 passed. |
| Automated `get_time` success | Passed | Test checks `Asia/Karachi` response and ISO 8601 timestamp; run #14 and #15 passed. |
| Automated invalid-timezone handling | Passed | Test expects a tool error for an invalid IANA timezone; run #14 and #15 passed. |
| Wrangler dry-run/build | Passed | Step 01 CI bundle job succeeded in run #15. |
| Live deployment | Verified | Cloudflare deployment run [#2](https://github.com/IIPatel/learn-mcp/actions/runs/46043701703) completed successfully; active deployment was verified at 100%. |
| Live MCP Inspector calls | Not yet verified | Call both `greet` and `get_time` against the deployed endpoint. |
| Claude client | Screenshot received; invocation not independently inspected | `claude.png` is committed under the official filename. Confirm the image visibly shows the model calling `greet` and displaying the result. |
| ChatGPT client | Screenshot received; invocation not independently inspected | `chatgpt.png` is committed under the official filename. Confirm the image visibly shows the model calling `greet` and displaying the result. |
| Submission hygiene | In progress | Live URL and both screenshots with exact official filenames are present. Confirm screenshot content, complete Inspector checks, then tag and submit. |

## Run and validate

From this directory:

```bash
npm install
npm run typecheck
npm test
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. Use MCP Inspector against that URL and list/call both tools. After that, repeat the tool calls against the deployed URL and in the target AI clients.

The Workers Vitest suite covers:
- 20 concurrent `greet` calls with distinct names, checking that responses do not leak or mix request data.
- `get_time` with `Asia/Karachi`, checking the timezone label and ISO 8601 timestamp.
- An invalid IANA timezone, checking that the tool returns a recoverable error.

## Build and deployment

The fork's PR validation workflow runs Step 01 type-checking, tests and Wrangler dry-run. The CI install uses npm's legacy peer resolver as a workaround for an npm Arborist crash observed on the GitHub-hosted runner; package versions remain explicitly declared.

The separate `.github/workflows/deploy-workers.yml` workflow deploys both isolated Workers using the repository Actions secret `CLOUDFLARE_API_TOKEN`. The token is never committed or printed in logs. The code and test suite were validated after the latest upstream sync; notes-only changes followed. The last verified Worker deployment remains run [#2](https://github.com/IIPatel/learn-mcp/actions/runs/46043701703).

```bash
npm run deploy
```

## Quality review (ChatGPT review of the current code)

| Area | Provisional score | Evidence and gap |
|---|---:|---|
| Correctness | 9.0/10 | Automated tests, typecheck and Wrangler bundle pass, including concurrency and both `get_time` paths. Live MCP Inspector and client invocations remain unverified. |
| Security and isolation | 9.5/10 | No secrets or persistent user data; inputs are bounded; a fresh MCP server is constructed per request; no request-specific module state. Authentication is intentionally out of scope for Step 01. |
| Clarity | 9.5/10 | Small server factory, descriptive tool schemas, explicit timezone failure handling and focused tests. |

These are evidence-based but provisional grades, not a claim that the step is complete. Correctness cannot reach the target until live tool calls and required client evidence are verified. Step 01 is not one of the bootcamp's designated milestone steps requiring a second-AI review; this ChatGPT review is documented as the selected workflow adaptation, not represented as an independent second-AI review.

## Environment and security

- No secrets are required.
- `.dev.vars.example` is a placeholder only; do not commit real `.dev.vars` files.
- Worker name: `learn-mcp-step-01`.
- Existing `etsy-mcp` and `shineon-mcp` Workers are out of scope and must not be modified.

## Client evidence

- Claude screenshot: received and committed as `claude.png`.
- ChatGPT screenshot: received and committed as `chatgpt.png`.
- The original uploaded files were renamed at the Git tree level; the image blobs were preserved byte-for-byte.
- The repository listing confirms both exact filenames are present. Their visual contents have not yet been independently inspected in this workflow, so verify that each shows the model actually calling `greet` and displaying the tool result. A manually written greeting or a Cloudflare dashboard screenshot is not evidence of a client tool call.
- Do not tag `step-01-done` until the screenshots are confirmed and every pass/fail item in the submission checklist is satisfied.

## Lessons to carry forward

- Verify both automated behaviour and actual client behaviour; a green deployment is not an end-to-end MCP test.
- Keep deployment verification, protocol smoke tests and client screenshots as separate evidence.
- Add tests for every exposed tool, including valid and invalid input paths, before calling a step complete.
