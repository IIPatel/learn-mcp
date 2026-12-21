# Observability runbook

Workers Logs, traces and metrics are enabled in `cloudflare.config.ts` with persistent Cloudflare destinations and full head sampling for this bootcamp Worker.

## What to inspect

- **Invocation failures / HTTP errors:** Cloudflare dashboard → Workers & Pages → `learn-mcp-step-17` → Observability → Logs.
- **Tool-level diagnostics:** search structured records by `event=mcp_tool_call`, then filter by tool name, request ID, duration and outcome. Custom spans are named `mcp.tool`, `db.tenant_transaction`, `queue.consume`, `queue.publish_business_event`, `queue.publish_order_imports`, and `workflow.create_sales_report` / `workflow.create_task`. Records must never contain access tokens, passwords, connection strings, full customer records or raw tool arguments.
- **Cross-service latency:** open the request trace and inspect Worker spans alongside database, Queue and Workflow operations. Correlate using the request ID carried in the tenant envelope.
- **Traffic and performance:** Observability → Metrics; compare request volume, errors and CPU time over the same interval.
- **Queue delivery:** inspect each Step 17 Queue's backlog, retries and dead-letter queue independently.
- **Workflow failures:** inspect the Step 17 sales-report Workflow instances and their step errors.

## Incident triage

1. Capture the timestamp, request ID, tool name and client.
2. Find the structured tool-call record; distinguish validation/authorization failures from domain failures.
3. Follow the trace into Neon/Hyperdrive, Queue or Workflow spans and identify the slow or failed boundary.
4. Check current tenant membership/role before retrying consequential work.
5. Reproduce with a read-only integration test first. Never replay a write from a production trace without explicit approval.

## Privacy and retention

Log stable pseudonymous user identifiers only where operationally necessary. Never log bearer tokens, OAuth codes, secrets, SQL parameters, full PII or complete tool payloads. Cloudflare retention follows the account's configured Workers Logs/traces retention.
