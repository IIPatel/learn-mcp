# Step 17 eval results

The canonical eval set is `prompts.json` (30 cases). The automated script reads the live staging `tools/list`, asks Claude to select a tool and arguments, and runs a second Claude Messages API request through Anthropic's remote MCP connector with an explicit allowlist of read-only tools only. Write/admin/destructive tools remain disabled and are never executed by the automated run.

## Results

| Client / phase | Reported PASS | Total | Reported FAIL | NOT TESTED | Status |
|---|---:|---:|---:|---:|---|
| Claude API choice-only | pending | 30 | — | 30 | Await staging token and Anthropic API key |
| Claude API read-only MCP run | pending | read-only subset | — | — | Pending staging run |
| claude.ai manual | 18 | 30 | 0 | 12 | Partial; tool-level results reported, not a complete widget pass |
| Claude Desktop manual | pending | 30 | — | 30 | Not used; claude.ai is the selected Claude client |
| ChatGPT manual | 12 | 30 | 0 | 18 | Partial; conservative scoring where widget evidence was unavailable |

These are the clients' reported manual-run scores, not a completed 30-case evaluation. The Claude report awarded PASS to several cases where the tool and returned data were observed but the expected widget was not independently confirmed. The ChatGPT report marked those same widget-unverified cases NOT TESTED. Keep the distinction visible; do not combine or average the scores.

### Claude manual run — reported results

- PASS: E01–E14, E16, E18, E27, E29 (18 cases).
- NOT TESTED: E15, E17, E19–E26, E28, E30 (12 cases).
- FAIL: none reported.
- E01 was rerun: `get_sales_summary` with `groupBy: "month"` returned 12 monthly groups and the sales widget.
- E10 returned 10 orders and an orders widget.
- The report said widgets were only positively identified for E01 and E10. For E11, E12, E14, E16 and E18, tool/data success was reported but the expected widget was not confirmed.
- E05 returned 53 all-time orders although the prompt asks for this month; the expected argument schema has no date filter. Tool/argument selection matched the JSON, but temporal correctness is unresolved.
- E27 returned an empty events list; the report did not confirm the expected events widget.
- E24 used the placeholder `task_123` and returned “Task not found”; no valid task fixture was available.

### ChatGPT manual run — reported results

- PASS: E01–E10, E13, E27 (12 cases).
- NOT TESTED: E11, E12, E14, E15, E16, E17, E18, E19–E26, E28–E30 (18 cases).
- FAIL: none reported.
- E01 was rerun: `get_sales_summary` with `groupBy: "month"` returned 12 monthly groups and the sales widget.
- E10 returned 10 orders, the orders widget and a pagination cursor.
- E11, E12, E14, E16 and E18 returned data from the expected tools, but their expected widgets were not independently verified; the client conservatively marked them NOT TESTED.
- E05 returned 53 orders without a month filter. The prompt asks for this month, but `prompts.json` expects only `question: "order_count"`; temporal correctness remains unresolved.
- E24 used the placeholder `task_123` and returned “Task not found”.
- E27 returned an empty events array; the expected events widget was not confirmed.
- E29 was not invoked because the connector reported a user-approval/login requirement and the user declined that path.
- E28's expected empty argument object does not match the connected tool schema, which requires `toolName` and `arguments`.

### Cross-client interpretation and safety

The reports agree that the read-only calls they executed selected the expected tools and arguments. Differences in PASS totals mainly reflect widget-verification criteria. An empty events result is a valid data result, but does not by itself prove that the expected widget rendered.

The 11 cases marked `manual-only` in `prompts.json` were not executed: E15, E17, E19, E20, E21, E22, E23, E25, E26, E28 and E30. They include settings/playbook changes, invitations and membership changes, company closure, report workflows/approval, event subscription, confirmation preparation and draft modification. They remain NOT TESTED; no real company data was changed to force a pass.

E24 is also NOT TESTED because `task_123` is a placeholder with no matching task. E28 needs its expected arguments or test design corrected before it can be meaningfully exercised. E02 and E05 need time-aware expected arguments or clarified assertions if the evaluation is intended to verify “this quarter” and “this month,” rather than only tool selection.

The company profile used for E01 had no historical sales in the earlier baseline run; its empty response was treated as a valid empty result, not as fabricated sales data. Later reported E01 runs returned 12 monthly groups. Do not merge those observations into one claim: they came from different observed company-data states.

The automated Claude API choice-only and read-only MCP runs remain pending. The script is `npm run evals`; it requires `MCP_URL`, `MCP_ACCESS_TOKEN`, and `ANTHROPIC_API_KEY` in the local ignored environment. No API run is claimed.

## Confirmed widget evidence

| Case | Claude | ChatGPT | Evidence |
|---|---|---|---|
| E01 | Sales widget observed | Sales widget observed | `claude.png`; `chatgpt.png` |
| E10 | Orders widget reported | Orders widget and pagination cursor observed | Additional client captures, if retained in the step folder |

The canonical screenshots remain `claude.png` and `chatgpt.png`. Existing additional captures are `chatgpt-2.png` and `chatgpt-3.png`. Do not claim these screenshots prove every eval case unless the relevant tool trace and UI are visible in them.

## Submission status

The manual evaluations are documented as partial. The official fallback for missing Claude API credits requires all 30 prompts to be manually evaluated in both claude.ai (or Claude Desktop) and ChatGPT; that fallback has not been met. The automated runs also remain pending. This document records observed results honestly and does not mark the complete eval requirement as satisfied.


## Latest ChatGPT re-evaluation — corrected results

A subsequent ChatGPT evaluation searched the complete connected tool catalogue and corrected the earlier omissions. It confirmed that `generate_sales_report` and `approve_report` exist. It also checked the date-scoped query behavior and looked for an isolated tenant. No isolated test company was reachable; only “Ibrahim's Personal Company” was available to the connection. No mutations were made.

**Corrected result: 7 PASS, 3 FAIL, 9 UNVERIFIED, 11 NOT TESTED (19 of 30 executed).** This is a partial evaluation, not a completed pass.

| ID | Tool | Verdict | Evidence / limitation |
|---|---|---|---|
| E01 | get_sales_summary | PASS | `groupBy: "month"`; 12 monthly groups; sales widget reported in text. |
| E02 | answer_business_question | FAIL | `top_products` returned all-time data despite “this quarter”; a query scoped from 2027-01-01 returned an empty result. |
| E03 | answer_business_question | PASS | `best_customers`; non-date prompt and result matched. |
| E04 | answer_business_question | FAIL | `revenue_by_category` returned all-time data despite “this year”; scoped query from 2027-01-01 returned empty. |
| E05 | answer_business_question | FAIL | `order_count` returned 53 all-time orders despite “this month”; scoped query from 2027-01-01 returned 0. |
| E06 | answer_business_question | PASS | `average_order_value`; non-date prompt. |
| E07 | answer_business_question | PASS | `top_cities`; non-date prompt. |
| E08 | answer_business_question | UNVERIFIED | Returned 2026 months, but evidence does not establish whether “last year” was applied as a filter. |
| E09 | answer_business_question | PASS | `repeat_customers`; non-date prompt. |
| E10 | list_orders | PASS | `limit: 10`; 10 orders and orders widget reported in text. |
| E11 | find_customers | UNVERIFIED | Correct tool and argument; expected widget not independently verified. |
| E12 | find_customers | UNVERIFIED | Correct tool and argument; expected widget not independently verified. |
| E13 | describe_schema | PASS | Schema and table information returned. |
| E14 | get_company_settings | UNVERIFIED | Correct tool and settings returned; expected widget not independently verified. |
| E15 | update_company_settings | NOT TESTED | Manual-only write; no isolated company. |
| E16 | get_company_playbook | UNVERIFIED | Correct tool and playbook returned; expected widget not independently verified. |
| E17 | update_company_playbook | NOT TESTED | Manual-only write; no isolated company. |
| E18 | list_my_companies | UNVERIFIED | One company returned; expected widget not independently verified. |
| E19 | invite_member | NOT TESTED | Manual-only membership change. |
| E20 | remove_member | NOT TESTED | Manual-only membership change. |
| E21 | close_company | NOT TESTED | Destructive; must not run against the real company. |
| E22 | start_sales_report | NOT TESTED | Manual-only; current tool behavior does not express the prompt's “previous month” window. |
| E23 | generate_sales_report | NOT TESTED | Tool exists; manual-only. Prompt's date window is not represented by the JSON's empty expected arguments. |
| E24 | show_task_status | UNVERIFIED | Placeholder `task_123` not found; needs a real test task. |
| E25 | approve_report | NOT TESTED | Tool exists; manual-only approval. |
| E26 | subscribe_to_events | NOT TESTED | Manual-only subscription creation. |
| E27 | list_recent_events | UNVERIFIED | Empty event list; expected widget not independently verified. |
| E28 | prepare_action_confirmation | NOT TESTED | Manual-only; expected empty arguments do not match the connected tool schema, which requires `toolName` and `arguments`. |
| E29 | list_security_audit | UNVERIFIED | Audit entries returned; expected widget not independently verified. |
| E30 | add_to_draft | NOT TESTED | Manual-only draft modification; no isolated company. |

### Interpretation and outstanding work

- The three FAIL results are temporal correctness failures, not merely tool-selection mismatches. The prompts.json expected arguments for E02, E04 and E05 omit date bounds even though the natural-language prompts require them. The evaluation contract and/or server tool interface must be reconciled without weakening the date requirement.
- E08 remains UNVERIFIED because the observed data does not distinguish correct filtering from a dataset containing only 2026 records.
- Widget cases remain UNVERIFIED where the evaluator could not inspect the rendered UI. Missing widget evidence in tool-response text is not proof that a widget failed to render.
- E24 needs a valid task fixture; E27 needs an event fixture to verify a non-empty event result. These require isolated test data.
- The full tool catalogue confirms `generate_sales_report` and `approve_report` exist; their earlier absence was caused by incomplete tool discovery.
- E22/E23 need their prompt date windows reconciled with actual tool arguments. E28 needs expected arguments aligned with the connected schema before it can be meaningfully evaluated.
- The manual-only cases E15, E17, E19, E20, E21, E22, E23, E25, E26, E28 and E30 remain NOT TESTED. No disposable company was reachable, and no settings, memberships, reports, approvals, subscriptions, drafts or company records were changed.
- The evaluator could not visually inspect widgets. A human client-side check is still required for the nine UNVERIFIED cases where UI rendering is part of the expected result.

Do not merge or tag Step 17 as complete based on this partial run. The official full evaluation requirement remains unmet.


## Follow-up corrections and isolated test fixture (2027-01-02)

The implementation and canonical prompt specification were corrected after the partial ChatGPT run:

- `answer_business_question` now accepts inclusive `since` and `until` UTC dates. All ten fixed SQL queries apply both bounds while retaining the authenticated `org_id` predicate. The handler rejects an inverted date range.
- E02, E04 and E05 now require explicit current-quarter, current-year and current-month UTC date bounds. E08 now requires the previous complete UTC calendar year. `scripts/eval-mcp.mjs` resolves the date tokens at run time, so the expectations do not go stale.
- E22 now matches the actual no-argument trailing-12-month `start_sales_report` tool. E23 now passes explicit previous-calendar-month `fromDate` and `toDate`. E24 now uses `get_report_status` with the report run ID produced by E23, because `generate_sales_report` returns a Workflow run ID rather than an MCP task ID. E25 is linked to the same report run. E28 now supplies the required `toolName` and exact `arguments`.
- The customer, company-settings, playbook, companies, events and security-audit tools now return matching `widgetKind` data through a shared MCP App resource. The React widget renders these views. The draft tool also has a draft-result widget. The widget checker was expanded to require the app-tool registrations and resource.
- Unit coverage now checks that every fixed business-question query includes both inclusive date bounds.

An isolated Better Auth tenant named **Step 17 Evaluation Sandbox** was provisioned in the Step 17 auth D1 database for the current Step 17 user, with the `shared` database tier. Its separate organization ID is used only as the tenant key for row-scoped Step 17 Postgres records. The sandbox has 5 customers, 4 products, 53 orders and 61 order-item rows copied from the `demo-stockroom` fixture. The copied order dates are shifted forward one calendar year, so the sandbox covers January–December 2026 for E08 while current-period 2027 cases remain empty. A synthetic, unverified member `step17-eval-member@example.test` was added solely to support the remove-member test. The invitation target is `step17-eval-invite@example.test`; the invite tool does not send email.

The existing “Ibrahim's Personal Company” records were not changed. The sandbox is not yet proven reachable through an OAuth token: the user must reconnect to the Step 17 MCP server and select **Step 17 Evaluation Sandbox**. No manual-only MCP cases have yet been run in the sandbox. The implementation changes are committed to the feature branch but have not yet been deployed or validated by CI at the time of this note.

**Current status:** implementation/spec corrections and test fixture provisioning are complete; live deployment, CI, client widget verification and the 30-case manual evaluations remain outstanding. Do not treat the evaluation requirement as complete.


## Deployment and fixture verification update (2027-01-02)

The corrected Step 17 Worker was deployed successfully. GitHub Actions run [53249747520](https://github.com/IIPatel/learn-mcp/actions/runs/53249747520) passed both `validate` and `deploy`, including unit tests, TypeScript, widget checks, architecture checks, the independent authentication migration, and live OAuth, JWKS, MCP challenge and shared/enterprise database health checks.

The sandbox fixture was verified after shifting the copied `demo-stockroom` order dates forward one calendar year. It now contains 53 orders from 2026-01-08 through 2026-12-31 across all 12 months. Read-only SQL checks against the sandbox confirm E02 (current quarter), E04 (current year) and E05 (current month) correctly have zero matching rows as of 2027-01-02, while E08's previous-calendar-year window contains 12 monthly groups. These checks validate the data fixture and date predicates; they are not substitutes for the MCP client evaluation.

The latest seed script applies the same one-year date shift when creating a fresh evaluation tenant. The Worker is live, but the 30-case Claude/ChatGPT evaluation has not yet been rerun against the sandbox. The user must reconnect to Step 17 and select **Step 17 Evaluation Sandbox** to obtain a token bound to that tenant before the client-side evaluation can proceed.
