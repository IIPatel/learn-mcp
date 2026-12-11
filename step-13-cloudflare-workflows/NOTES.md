# Step 13 — Durable Jobs with Cloudflare Workflows

Live MCP endpoint: https://learn-mcp-step-13.yolkova.workers.dev/mcp

## What I built

A company-scoped annual sales-report workflow using Cloudflare Workflows. The MCP tools start a report, return its run ID, expose progress and results, and accept an administrator's approval. The workflow reads sales data from Neon, prepares monthly, product and customer summaries, saves the report, and waits for an approval event before publication.

## Important implementation choices

- Workflow progress is persisted in named steps so completed work can be resumed rather than repeated.
- Report status and approval access are scoped to the caller's company and run ownership.
- The publication step rechecks the approver's current company role and the starter's membership immediately before publishing.
- The authorization regression test simulates an approver being demoted after approval and a starter being removed; both cases block publication. This is a controlled test of the same authorization gate, not a live membership change or an end-to-end test that mutates a real pending report.
- The report fixture data is company-scoped. The repository's seed script still needs its product-column mapping aligned with the current Neon schema; the test company was seeded using the matching schema.

## How to run

Connect to the live MCP endpoint above in Claude or ChatGPT. Use `start_sales_report` to start a report, then `get_report_status` with the returned run ID to follow it to `awaiting_approval`. A company administrator can call `approve_report`; check the same run again with `get_report_status` to confirm its final state. The Worker is deployed as `learn-mcp-step-13` in the secondary Cloudflare account.

## Reflections

- **What I learned:** I learned how durable Workflow steps preserve progress, how `waitForEvent` supports human approval, and why authorization must be checked again immediately before a consequential action.
- **What was hard and how I got past it:** The hardest part was keeping the report lifecycle, Workflow execution status, tenant ownership and current approver permissions consistent. I separated the database report status from the platform execution status, kept run lookups tenant-scoped, and extracted the final authorization check so demotion and membership-loss cases could be tested.
- **What I will learn next:** I will deepen my understanding of Workflow retries, idempotency and observability, especially how to diagnose and recover safely from failures across deployed versions.
