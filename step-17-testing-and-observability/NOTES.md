Live MCP endpoint: https://learn-mcp-step-17.yolkova.workers.dev/mcp

## Submission notes

- Step 17 is deployed independently with dedicated authentication, shared and enterprise Neon branches, Hyperdrive connections, queues, workflow, and observability enabled.
- The date-range, MCP App widget, and evaluation-specification corrections are deployed. GitHub Actions run [53249747520](https://github.com/IIPatel/learn-mcp/actions/runs/53249747520) passed validation and live deployment, including OAuth, JWKS, `/mcp` challenge and both database health checks.
- Manual MCP evaluations were run against the connected Step 17 server in claude.ai and ChatGPT. The latest corrected ChatGPT run reports 7 PASS, 3 FAIL, 9 UNVERIFIED and 11 NOT TESTED (19/30 executed). The earlier Claude report remains 18 PASS, 0 FAIL and 12 NOT TESTED, with widget-verification caveats. These are partial results, not a completed 30-case evaluation. See `evals/README.md` for the corrected case-level record.
- The clients' PASS totals are not directly comparable: Claude counted some successful tool/data responses despite missing widget confirmation, while ChatGPT conservatively marked those cases NOT TESTED. The expected widgets were positively identified for E01 and E10; E01 was rerun in both clients.
- An isolated `Step 17 Evaluation Sandbox` tenant has now been provisioned in Step 17 auth D1 and seeded in the shared Step 17 Neon branch with 5 customers, 4 products, 53 orders and 61 order items dated across January–December 2026. A synthetic unverified member supports the remove-member case. The existing Ibrahim's Personal Company data was not changed. The new tenant still needs an OAuth reconnect/selection before manual evaluation.
- E02, E04, E05 and E08 now have explicit dynamic UTC date-bound expectations; the business-question SQL accepts inclusive `since` and `until` bounds. E22/E23/E24/E25 now reflect the actual report Workflow/run-ID behavior. E28 supplies the required confirmation tool and argument payload. The widget implementations now cover customers, company settings, playbook, companies, events and security audit.
- Automated Claude API choice-only and read-only MCP evaluations remain pending; no automated run is claimed. The `npm run evals` script remains in the project.
- The canonical client evidence files are `claude.png` and `chatgpt.png`; the additional ChatGPT captures are retained as `chatgpt-2.png` and `chatgpt-3.png`. The existing screenshots are not claimed to prove all 30 cases.
- The architecture guard is intentionally fail-closed. Its negative test verifies that importing a database driver directly across the approved boundary is rejected.
- No production orders or other business records were created to manufacture evaluation data.

- The Worker deployment and its CI validation are complete. The latest source commit also returns the applied `since` and `until` bounds with business-question results; GitHub Actions validation passed on that commit. Read-only date-window checks against the sandbox confirm 0 current-quarter top-product rows, 0 current-year category rows, 0 current-month orders and 12 monthly groups in the previous calendar year. The final metadata change is queued for the same gated live deployment. The nine previously unverified cases and eleven manual-only cases have not yet been rerun through the connected clients. Do not merge or tag until the complete evaluation is genuinely finished.

## Reflection

I learned how to combine MCP tool testing with tenant isolation, CI validation, and production observability in a separately deployed Worker.

The hardest part was getting the independent database and authentication resources connected correctly while preserving the security boundaries. I worked through it by validating each resource and deployment step, then checking the live endpoint and CI results.

Next, I want to deepen my skills in automated evaluation, trace-based debugging, and secure multi-tenant agent systems.

