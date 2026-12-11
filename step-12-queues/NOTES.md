Live MCP URL: https://learn-mcp-step-12.ipatel-me.workers.dev/mcp

# Step 12 — Queues

## What is built

- Background order import through `bulk_import_orders`; the tool returns an import ID immediately.
- `get_import_status` reports processed/failed row counts, completion state and up to 25 failure reasons.
- CSV contract: `customer_id,product_id,quantity,order_date`; maximum 500 rows and 180 KB.
- Producer sends batches of 50 rows, each wrapped in the Step 7 tenant envelope.
- Queue consumer re-checks current company membership and import permission before processing each message.
- One Neon transaction per 50-row message; import ID + row number and deterministic order IDs make duplicate delivery safe.
- Invalid rows are retained with a reason; repeated message failures move to the dead-letter queue and are marked failed by its consumer.

## Shared infrastructure note

Cloudflare's D1 database quota was reached, so Step 12 reuses Step 11's D1 authentication database. Step 12 has its own KV namespace and queues. The existing Step 11 Hyperdrive configurations are reused; migration 009 was applied to both shared and enterprise databases on the existing Neon `step-10` branch. Earlier Workers were not changed.

## Client test plan

Use the same sample CSV in Claude and ChatGPT. Include:
- one valid customer/product row;
- one unknown customer ID;
- one unknown product ID;
- one invalid quantity;
- one impossible calendar date.

Start `bulk_import_orders`, capture the returned import ID, then poll `get_import_status` until it is finished. Verify valid rows are written once and failed rows include their row numbers and reasons.

For the authority test, queue a multi-message import, allow an initial batch to finish, revoke the initiating user's company membership before the remaining messages are consumed, then verify those remaining rows are refused rather than written. Verify dead-letter rows are also marked failed.

## Evidence and submission

- [ ] `claude.png` and `chatgpt.png` show the import being started and final status, including failed rows.
- [ ] Additional numbered screenshots are included only if needed; crop private data.
- [ ] Verify live endpoint, retry behavior, duplicate delivery and membership revocation before tagging.
- [ ] Sync fork, commit Step 12 to `main`, create and push `step-12-done`, then update the submission form.
- [ ] Practice answers: [write your own answers here before submission].

## File uploads extension — future improvement

The current tool sends CSV text through the model context. When clients support MCP File Uploads, the server can issue a short-lived upload target and accept the CSV directly into private object storage (for example, R2) under an `org:<orgId>:` key. The consumer would then read the object in bounded chunks, retaining the same tenant envelope, row-level idempotency and status reporting without routing the file bytes through the model.

## Reflection — replace these prompts with your own three lines before tagging

- What I learned: [write in your own words]
- What was hard and how I got past it: [write in your own words]
- What I will learn next on my own: [write in your own words]
