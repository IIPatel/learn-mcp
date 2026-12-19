# Step 17 eval results

The canonical eval set is `prompts.json` (30 cases). The automated script reads the live staging `tools/list`, asks Claude to select a tool and arguments, and runs a second Claude Messages API request through Anthropic's remote MCP connector with an explicit allowlist of read-only tools only. Write/admin/destructive tools remain disabled and are never executed by the automated run.

## Results

| Client / phase | Passed | Total | Status |
|---|---:|---:|---|
| Claude API choice-only | pending | 30 | Await staging token and Anthropic API key |
| Claude API read-only MCP run | pending | read-only subset | Pending staging run |
| claude.ai manual | 1 | 30 | Partial — E01 passed; remaining 29 not yet evidenced |
| Claude Desktop manual | pending | 30 | Not used; claude.ai is the selected Claude client |
| ChatGPT manual | 1 | 30 | Partial — E01 passed; remaining 29 not yet evidenced |

### Confirmed manual cases

| Case | Prompt | Claude first pass | Claude final | ChatGPT first pass | ChatGPT final | Evidence |
|---|---|---|---|---|---|---|
| E01 | Summarize our sales by month. | Pass — `get_sales_summary`, `groupBy: month`, sales widget returned; empty dataset | Pass — same observed result | Pass — `get_sales_summary`, `groupBy: month`, sales widget displayed; empty dataset | Pass — same observed result | `claude.png`; `chatgpt.png`, `chatgpt-2.png`, `chatgpt-3.png` |

The company profile used for E01 was newly created and had no historical sales. The zero-row response is therefore recorded as a valid empty result, not as fabricated sales data. The tool call and widget succeeded in both clients. This confirms E01 only; it does not establish a pass for the other 29 prompts.

Record first-pass and final results here after each real run. Do not mark a case passed without observing the selected tool/arguments or client result. The automated script is `npm run evals`; it requires `MCP_URL`, `MCP_ACCESS_TOKEN`, and `ANTHROPIC_API_KEY` in the local ignored environment.
