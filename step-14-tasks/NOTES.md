https://learn-mcp-step-14.yolkova.workers.dev/mcp

# Step 14 — Long-Running Work with MCP Tasks

## What I built

Step 14 extends the Step 13 sales-report Workflow with the MCP Tasks extension. A Tasks-capable client can receive a durable task handle, poll `tasks/get`, answer a long-report elicitation through `tasks/update`, and cancel the backing Workflow through `tasks/cancel`. The task record is stored in Neon and is scoped to the initiating company and user.

The Step 13 `start_sales_report` and `get_report_status` tools remain available as the compatibility path for clients that do not advertise Tasks.

## Important implementation choices

- The task ID is the Cloudflare Workflow instance ID. The Neon `mcp_tasks` row is committed before the handle is returned, so the first `tasks/get` can resolve it.
- The server only returns `resultType: "task"` when the current `tools/call` request advertises `io.modelcontextprotocol/tasks` in its per-request client capabilities.
- Task state is durable in Neon, not in a Worker isolate. Every read, update and cancellation is checked against the authenticated company and initiating user.
- Cancellation terminates the Cloudflare Workflow instance; it is not just a UI status change.
- Reports longer than 12 months pause at `input_required`. The Workflow rechecks the starter's membership and binds the confirmation event to the original company and user before continuing.
- If the starter is removed while the task waits, the next task poll cancels the Workflow and records the reason.
- The TaskStatus MCP App renders task state and the completed report result.
- The shared and enterprise databases are separate Step 14 Neon branches with the Step 13 schema migrations plus migration 011 for `mcp_tasks`.

## Client support status

- **Claude Free:** Tasks is not included in the plan eligibility described by the step README. The documented GA plans are Pro, Max and Ultra; Team and Enterprise were described as rolling out.
- **ChatGPT:** The MCP client support matrix does not currently list Tasks as a supported extension. Do not assume Tasks support from MCP Apps support.
- **No Step 14 client workflow was verified:** the current ChatGPT session exposes the Step 13 (`M_13`) sales-report actions, not Step 14 (`M_14`) actions. A report run through `M_13` must not be counted as evidence for this Step 14 endpoint. The Step 14 endpoint, OAuth discovery, deployment, both database connections, and automated tests are verified independently, but a live Step 14 tool call, report run/status retrieval, and client-side Tasks negotiation remain unverified. Do not claim that the compatibility fallback was exercised through Step 14 until `M_14` tools are actually exposed and used.
- The Step 14 client screenshots should therefore show the Step 13 fallback report tools working in each client and make the native Tasks support limitation clear. If a client advertises Tasks at test time, show the task lifecycle instead.

## How to run

For a client that supports Tasks, call `generate_sales_report` for a period longer than 12 months, inspect the task with `tasks/get`, answer the `confirm_report` input request with `tasks/update`, and retrieve the completed result with `tasks/get`. Use `tasks/cancel` to terminate a running report.

For clients without Tasks, call `start_sales_report`, poll with `get_report_status`, and use the manager approval flow from Step 13.

## Practice

Practice: not attempted yet.

## Reflections

- **What I learned:** I learned how the Tasks extension separates client-visible task state from the durable Workflow that performs the work, and how per-request capability negotiation preserves compatibility.
- **What was hard and how I got past it:** The hardest part was keeping task state durable across Worker instances while enforcing company and user ownership at every task operation. I stored task state in Neon, mapped task IDs directly to Workflow IDs, and rechecked membership before resuming after elicitation.
- **What I will learn next:** I will learn how to add task notifications and improve observability without weakening the stateless, authenticated task model.
