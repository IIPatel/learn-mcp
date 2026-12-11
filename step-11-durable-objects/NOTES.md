Live MCP URL: https://learn-mcp-step-11.ipatel-me.workers.dev/mcp

# Step 11 — Durable Objects

## What is built

- Implemented a SQLite-backed `UserState` Durable Object for per-user draft orders and write-rate-limit state.
- Object names are derived from the verified company and user identity (`org:<orgId>:user:<userId>`), so users in different companies do not share state.
- Added `add_to_draft`, `view_draft`, `clear_draft` and `submit_draft`. Submission creates the order in Neon and clears the draft only after the save succeeds; submission is idempotent.
- Enforced the per-user limit of 20 write-tool calls per minute across draft writes and other registered write tools, including semantic policy-document writes.
- Added an alarm to expire drafts left untouched for 24 hours.
- Added company-scoped customer lookup by name and product lookup that returns catalog IDs and prices, allowing the assistant to resolve names internally rather than asking the user for database IDs.
- Migrated the step's Cloudflare configuration and build/deploy workflow to the typed Cloudflare CLI (`cf`) configuration.

## Isolation and deployment

- Git branch: `step-11-cf-migration`.
- Neon branch: `step-10` (the isolated Step 11 application tenant is seeded separately within this branch).
- Worker: `learn-mcp-step-11`.
- Live endpoint: `https://learn-mcp-step-11.ipatel-me.workers.dev/mcp`.
- The latest successful Cloudflare Build deployed Worker version 10 from commit `6bec033548f242d9348b2afa9dbaf8d79a5327fe`; that version received 100% traffic.
- Secrets remain in Cloudflare and are not committed. The repository contains only `.dev.vars.example`.

## Validation and client evidence

### Verified

- [x] Latest successful build completed typecheck, all unit tests, security checks, migration checks and production build.
- [x] Unit tests: 80 passed across 11 test files.
- [x] Security checks passed for fixed queries, tenant joins, list/summary/write predicates, the `forTenant` boundary, RLS `WITH CHECK`, and fail-closed matrix guards.
- [x] Step 08 migration compatibility checks passed, including vector dimensions, HNSW and forced tenant RLS.
- [x] Cloudflare deployment completed successfully; Worker version 10 is deployed at 100% traffic.
- [x] Live client workflow resolved Amina Khan by name, resolved Desk Lamp and Notebook Set through the catalog, returned catalog prices, and built the $51.00 subtotal draft without submitting it.
- [x] A previous live draft submission saved order `b224f96a-6adb-4f6f-a078-76029a6000e1` for Amina Khan: one Desk Lamp at $32.00 and two Notebook Sets at $9.50 each.
- [x] Claude and ChatGPT screenshot evidence has been committed in this folder. The required `claude.png` and `chatgpt.png` are present, with additional numbered captures for the longer conversations and rate-limit evidence.

## Submission items

- [x] Step 11 code and supporting documentation are in `step-11-durable-objects/`.
- [x] Required screenshot filenames `claude.png` and `chatgpt.png` are present; supplementary captures are included.
- [x] Live MCP URL is recorded at the top of this file.
- [x] Three reflections are recorded below.
- [ ] Create and push the `step-11-done` tag after the final main-branch commit.
- [ ] Update the bootcamp submission form after the step is tagged.

## Reflection

- What I learned: I learned how Durable Objects provide strongly consistent per-user state for multi-call workflows and rate limits while the MCP Worker remains stateless.
- What was hard and how I got past it: The hardest part was migrating the build and deployment path to the typed Cloudflare CLI while preserving tenant isolation and proving the write limit; I worked through the build failures, added focused tests, and verified the deployed workflow.
- What I will learn next on my own: I will explore Durable Object alarms, concurrency and operational behavior in more depth, and compare them with database-backed state and other coordination patterns.
