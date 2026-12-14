https://learn-mcp-step-16.yolkova.workers.dev/mcp

Deployment: live on Cloudflare Worker `learn-mcp-step-16`. Deployed version `4b2ec042-5a5d-4999-9985-2dffb590a10b` is serving 100% of traffic.

Verification:
- GitHub Actions deployment and security-validation run: https://github.com/IIPatel/learn-mcp/actions/runs/49279725893 (successful).
- The workflow passed typechecking, unit and security regression tests, migration and tenant-isolation checks, secret/security-boundary checks, Cloudflare build/deploy, live OAuth/MCP checks, and both Neon branch checks.
- ChatGPT connected successfully and completed `get_company_settings` and `list_orders` using the authenticated session. Settings returned USD, fiscal-year start month 1 (January), and sales threshold 1000.00. Orders returned an empty list (0 orders); no company ID was supplied and no records were changed.
- Claude previously completed the same two read-only tools successfully for the signed-in company.
- Neither manual client check attempted cross-tenant access. The security regression and tenant-isolation tests are covered by the successful workflow above.
- Evidence files: `chatgpt.png`, `chatgpt-02.png`, and `chatgpt-03.png` are consecutive parts of the long ChatGPT result capture; `claude.png` contains the Claude result.

What I learned: I learned that MCP permissions must match the scopes a client actually requests, while write, administrator, and destructive operations remain separately protected.
What was hard and how I got past it: The hardest part was tracing a connection that authenticated successfully but was still blocked at tool authorization. Comparing the live token scopes and server behavior exposed the mismatch, which I corrected and regression-tested.
What I will learn next on my own: I will build on this by learning to design repeatable security evaluations and observability for multi-tenant MCP servers.
