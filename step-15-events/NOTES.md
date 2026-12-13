# Step 15 — Events submission notes

Live MCP endpoint: https://learn-mcp-step-15.yolkova.workers.dev/mcp

## Release and live verification

- Source branch: `bootcamp/step-15-events`.
- Verified release commit: `a2b433ed7930774bd42e0cf018740ed99e5d73ad` (`Deploy verified Step 15 release`).
- GitHub Actions run [#48993632913](https://github.com/IIPatel/learn-mcp/actions/runs/48993632913) completed successfully. It passed migration invariants, disposable PostgreSQL migration/RLS checks, typechecking and unit tests, Cloudflare build-output validation, deployment, live OAuth/MCP checks, both Neon branch checks, and CIMD metadata transport verification.
- Deployed Worker: `learn-mcp-step-15`; deployment ID `0c3bc982-3f2d-49e8-a212-79e5be35fce3`; version `5b0bf196-3d51-482d-82aa-fc1f5021a64c`; 100% traffic.
- The event-outbox JSONB serialization defect was corrected using postgres.js `tx.json(data)`, with a regression test. The release above includes that fix.
- Step 14's Worker, source, secrets, and database were not modified by the Step 15 release.

## Demonstrated workflow

The live Stockroom workflow was exercised through the connected MCP server. Both orders were submitted once, independently verified in the order list, and later matched to their corresponding `order.created` events in `list_recent_events`.

| Order ID | Event ID | Customer | Item | Total |
|---|---|---|---|---:|
| `34a83136-a256-48ac-9968-8aa22cb49c6d` | `evt_b796d3d5b71940e58722e8033e4b10fc` | Amina Khan | Desk Lamp × 1 | USD 32.00 |
| `d2374c18-e310-4e62-a437-de80fc22cd69` | `evt_e2d270ecb0924a3ba6b28f0452ab03b6` | Amina Khan | Desk Lamp × 1 | USD 32.00 |

The second event initially did not appear in the first polling result. A later read returned both events, and the second event's order ID matched exactly. No order was resubmitted to resolve the delay.

**Delivery limitation:** the demonstrated client path was the `list_recent_events` polling fallback. The implementation advertises poll delivery only; native MCP Events push/webhook delivery was not demonstrated and is not claimed.

## Architecture and tenant isolation

- Neon is the source of truth. The order and its outbox event are inserted in the same transaction, so a failed order transaction cannot leave a committed event.
- The outbox envelope carries tenant, actor, request, and stable event identifiers.
- A scheduled relay publishes pending outbox rows to the Cloudflare business-events Queue. The queue consumer rechecks current membership before delivery.
- Events are stored in Step 11 `UserState` Durable Objects, keyed by company and user. This prevents subscriptions and event history from being shared across companies.
- Durable Object storage deduplicates events by stable event ID. The polling fallback backfills committed outbox rows before advancing its cursor.
- Database row-level security is enabled and forced on the Step 15 tenant tables; the CI migration/RLS checks and tenant-isolation tests passed.

## Submission evidence

- `claude.png`: Claude client workflow showing the submitted order and matching `order.created` event.
- `chatgpt.png`: ChatGPT client result showing the second matching event, its order ID, and the polling-fallback limitation.
- Project-defence video: deferred; no video link is claimed yet.

## Reflection

What I learned: I learned how to connect a transactional outbox, a scheduled queue relay, and per-user Durable Objects to deliver company-scoped business events without coupling event delivery to the original order transaction.

What was difficult and how I resolved it: The hardest part was tracing an event across several asynchronous stages. I followed the same event ID and order ID through the database outbox, queue publication, and client polling, and fixed a JSONB serialization defect with a regression test.

What I will learn next: I will investigate secure webhook-based event delivery and test it with a client that explicitly supports native MCP Events.
