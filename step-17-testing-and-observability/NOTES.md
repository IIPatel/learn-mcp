Live MCP endpoint: https://learn-mcp-step-17.yolkova.workers.dev/mcp

## Submission notes

- Step 17 is deployed independently with dedicated authentication, shared and enterprise Neon branches, Hyperdrive connections, queues, workflow, and observability enabled.
- CI validation passed on the latest pre-evaluation evidence/documentation commit. The deployment and live smoke checks passed on the Worker source deployment. The evaluation-documentation update is being committed separately and requires its own CI result.
- Manual MCP evaluations were run against the connected Step 17 server in claude.ai and ChatGPT. The reports recorded Claude: 18 PASS, 0 FAIL, 12 NOT TESTED; ChatGPT: 12 PASS, 0 FAIL, 18 NOT TESTED. These are partial client-reported results, not a completed 30-case evaluation. See `evals/README.md` for case-level detail and widget-verification caveats.
- The clients' PASS totals are not directly comparable: Claude counted some successful tool/data responses despite missing widget confirmation, while ChatGPT conservatively marked those cases NOT TESTED. The expected widgets were positively identified for E01 and E10; E01 was rerun in both clients.
- The 11 `manual-only` cases were not executed because they change settings/playbooks, membership, company state, workflows, subscriptions or a draft. No real company records were created, updated or deleted during these evaluations.
- E24 remains untested because `task_123` is a placeholder with no matching task. E28's expected `{}` arguments do not match the connected tool schema. E02/E05 have time-period wording but no date argument in the expected JSON, so their time-specific correctness is unresolved.
- Automated Claude API choice-only and read-only MCP evaluations remain pending; no automated run is claimed. The `npm run evals` script remains in the project.
- The canonical client evidence files are `claude.png` and `chatgpt.png`; the additional ChatGPT captures are retained as `chatgpt-2.png` and `chatgpt-3.png`. The existing screenshots are not claimed to prove all 30 cases.
- The architecture guard is intentionally fail-closed. Its negative test verifies that importing a database driver directly across the approved boundary is rejected.
- No production orders or other business records were created to manufacture evaluation data.

## Reflection

I learned how to combine MCP tool testing with tenant isolation, CI validation, and production observability in a separately deployed Worker.

The hardest part was getting the independent database and authentication resources connected correctly while preserving the security boundaries. I worked through it by validating each resource and deployment step, then checking the live endpoint and CI results.

Next, I want to deepen my skills in automated evaluation, trace-based debugging, and secure multi-tenant agent systems.
