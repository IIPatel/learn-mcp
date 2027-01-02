Live MCP endpoint: https://learn-mcp-step-17.yolkova.workers.dev/mcp

## Submission notes

- Step 17 is deployed independently with dedicated authentication, shared and enterprise Neon branches, Hyperdrive connections, queues, workflow, and observability enabled.
- CI validation passed on the latest pre-evaluation evidence/documentation commit. The deployment and live smoke checks passed on the Worker source deployment. The evaluation-documentation update is being committed separately and requires its own CI result.
- Manual MCP evaluations were run against the connected Step 17 server in claude.ai and ChatGPT. The latest corrected ChatGPT run reports 7 PASS, 3 FAIL, 9 UNVERIFIED and 11 NOT TESTED (19/30 executed). The earlier Claude report remains 18 PASS, 0 FAIL and 12 NOT TESTED, with widget-verification caveats. These are partial results, not a completed 30-case evaluation. See `evals/README.md` for the corrected case-level record.
- The clients' PASS totals are not directly comparable: Claude counted some successful tool/data responses despite missing widget confirmation, while ChatGPT conservatively marked those cases NOT TESTED. The expected widgets were positively identified for E01 and E10; E01 was rerun in both clients.
- The 11 `manual-only` cases remain NOT TESTED because no isolated test company was reachable; the connected token could access only Ibrahim's Personal Company. No real company records were created, updated or deleted during the corrected evaluation.
- E02, E04 and E05 are now recorded as FAIL because the date windows in their prompts were not applied; their expected JSON arguments omit date bounds and need reconciliation. E08 remains UNVERIFIED. E24 uses a missing placeholder task, and E28's expected `{}` arguments do not match the connected tool schema. The full tool catalogue confirms `generate_sales_report` and `approve_report` exist.
- Automated Claude API choice-only and read-only MCP evaluations remain pending; no automated run is claimed. The `npm run evals` script remains in the project.
- The canonical client evidence files are `claude.png` and `chatgpt.png`; the additional ChatGPT captures are retained as `chatgpt-2.png` and `chatgpt-3.png`. The existing screenshots are not claimed to prove all 30 cases.
- The architecture guard is intentionally fail-closed. Its negative test verifies that importing a database driver directly across the approved boundary is rejected.
- No production orders or other business records were created to manufacture evaluation data.

## Reflection

I learned how to combine MCP tool testing with tenant isolation, CI validation, and production observability in a separately deployed Worker.

The hardest part was getting the independent database and authentication resources connected correctly while preserving the security boundaries. I worked through it by validating each resource and deployment step, then checking the live endpoint and CI results.

Next, I want to deepen my skills in automated evaluation, trace-based debugging, and secure multi-tenant agent systems.
