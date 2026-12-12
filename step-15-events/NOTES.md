# Step 15 — Events implementation notes

## Delivery design

- Neon is the source of truth. `event_outbox` is inserted in the same transaction as `orders` / `order_items`; a rollback therefore removes both the business write and its event.
- The outbox carries the Step 7 tenant envelope fields (`org_id`, `actor_user_id`, `request_id`) and stable `event_id`.
- A one-minute Cloudflare scheduled invocation visits active tenant IDs from D1, selects each tenant's database binding, sets `app.tenant_id` inside a Neon transaction, and publishes pending rows to the dedicated business-events Queue. The outbox row is marked published only after Queue accepts it. A crash between Queue acceptance and the database commit can redeliver; that is expected and handled idempotently.
- The Queue consumer rechecks current D1 membership before delivery and fans out to each active member's Step 11 `UserState` Durable Object. The DO key is company + user, so identical user IDs in different companies cannot share subscriptions or event history.
- The DO persists subscriptions, received events, deduplication IDs and the last monthly threshold delivered to each member. A duplicate queue message is acknowledged without adding a second event.
- `list_recent_events` is the tool fallback for clients without the Events extension. The protocol advertises only `poll` for both event types; push and webhook are deliberately not advertised because they are not implemented and must not be claimed.

## Event contracts

- `order.created`: `orderId`, `total`, `currency`, `customerName`. No email, address, or full customer record.
- `sales.threshold_reached`: `month`, `total`, `threshold`, `currency`. The monthly crossing is serialized with a transaction-scoped advisory lock and uses the company's existing `sales_threshold` setting.

## Build and verification path

- `npm run typecheck` runs the UI build, widget checks, generated Cloudflare Worker types, TypeScript, and unit tests.
- `npm run check:migration:events` verifies additive migration invariants.
- The GitHub Actions workflow applies migration 012 to a disposable PostgreSQL 17 service, verifies forced RLS, proves tenant A cannot insert or see tenant B's event, then runs typecheck/tests and `cf build`.
- CI is validation-only. It does not provision resources, run Neon migrations, or deploy a Worker.

## Operational trade-offs and remaining mode boundary

The bootcamp asks us to consider per-user UserState versus one DO per company. This implementation retains per-user UserState from Step 11 to reuse existing durable storage and preserve user-level subscription privacy. Company-wide events fan out by reading active memberships from D1, then calling each member's DO. This costs one DO call per active member, but avoids a company-wide object containing every member's private subscription data.

Cloudflare Workers can serve the poll contract without a long-lived response. The poll path backfills committed outbox rows from Neon before advancing its cursor. Poll and `create_order` share a company-scoped advisory lock, and outbox timestamps use `clock_timestamp()`, so the watermark advances during quiet periods without skipping events delayed in Cloudflare Queues. `maxAgeMs` can deliberately advance the replay floor and returns `truncated: true`; the DO's `list_recent_events` fallback retains seven days. Push requires a supported streaming transport and webhook requires callback DNS/IP verification, signed delivery, TTL refresh and unsubscribe handling. Neither mode is advertised until those security and transport requirements are implemented and tested.
