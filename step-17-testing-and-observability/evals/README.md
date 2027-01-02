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
