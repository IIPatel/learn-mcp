Live MCP endpoint: https://learn-mcp-step-17.yolkova.workers.dev/mcp

## Submission notes

- Step 17 is deployed independently with dedicated authentication, shared and enterprise Neon branches, Hyperdrive connections, queues, workflow, and observability enabled.
- CI validation passed on the latest evidence/documentation update. The deployment and live smoke checks passed on the Worker source deployment.
- The manual client evidence currently confirms E01 in Claude and ChatGPT. Both clients called `get_sales_summary` with `groupBy: "month"` and rendered the sales widget. The new company profile has no historical orders, so the empty result is expected. The remaining 29 manual cases and automated Claude API evaluation are not claimed as completed.
- The canonical client evidence files are `claude.png` and `chatgpt.png`; the additional ChatGPT captures are retained as `chatgpt-2.png` and `chatgpt-3.png`.
- The architecture guard is intentionally fail-closed. Its negative test verifies that importing a database driver directly across the approved boundary is rejected.
- No production orders or other business records were created to manufacture evaluation data.

## Reflection

I learned how to combine MCP tool testing with tenant isolation, CI validation, and production observability in a separately deployed Worker.

The hardest part was getting the independent database and authentication resources connected correctly while preserving the security boundaries. I worked through it by validating each resource and deployment step, then checking the live endpoint and CI results.

Next, I want to deepen my skills in automated evaluation, trace-based debugging, and secure multi-tenant agent systems.
