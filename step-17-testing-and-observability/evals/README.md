# Step 17 eval results

The canonical eval set is `prompts.json` (30 cases). The automated script reads the live staging `tools/list`, asks Claude to select a tool and arguments, and runs a second Claude Messages API request through Anthropic's remote MCP connector with an explicit allowlist of read-only tools only. Write/admin/destructive tools remain disabled and are never executed by the automated run.

## Results

| Client / phase | Passed | Total | Status |
|---|---:|---:|---|
| Claude API choice-only | pending | 30 | Await staging token and Anthropic API key |
| Claude API read-only MCP run | pending | read-only subset | Pending staging run |
| claude.ai manual | pending | 30 | Pending manual pass |
| Claude Desktop manual | pending | 30 | Pending manual pass |
| ChatGPT manual | pending | 30 | Pending manual pass |

Record first-pass and final results here after each real run. Do not mark a case passed without observing the selected tool/arguments or client result. The automated script is `npm run evals`; it requires `MCP_URL`, `MCP_ACCESS_TOKEN`, and `ANTHROPIC_API_KEY` in the local ignored environment.
