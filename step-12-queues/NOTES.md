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

- Step 12 uses a dedicated D1 authentication database. Its OAuth clients, consent records, tokens, sessions and signing keys are isolated from Step 11.
- Step 11 remains bound to its original D1 database; its existing user, company and OAuth records were not changed.
- Step 12 reuses the existing Step 11 Hyperdrive configurations; migration 009 was applied to both shared and enterprise databases on the existing Neon `step-10` branch. Earlier Workers were not changed.
- The prior Step 12 shared-D1 shortcut was removed after it was found to cause cross-step OAuth consent/resource interference.
- The existing user credential and company membership have not yet been migrated into the new Step 12 D1. The new database is schema-initialized and empty. First-time Step 12 registration is required; after registration, the existing company identity can be reattached to preserve its organization-scoped business data. Do not claim account migration is complete.

## Deployment verification (11 December 2026)

- Cloudflare Workers Build completed successfully for the `bootcamp/step-12-queues` branch (build `bba07133-df65-4f29-a5c4-238333487fc0`).
- Deployed Worker: `learn-mcp-step-12`.
- Active deployed version after the isolation build: `3a52f6eb-bdf1-4180-8258-7b53934912a0` (version 8).
- Build checks: TypeScript typecheck passed; unit tests passed; query-security checks passed; migration checks passed; production build and deploy completed.
- Cloudflare confirmed the producer, order-import consumer and dead-letter consumer are bound to the Worker.
- D1 auth schema and `tenant_config` are initialized in the dedicated Step 12 database; it contains no copied user, organization, OAuth client, consent, token or session records yet.
- The original Step 11 D1 still contains its original user/company membership and OAuth records.
- The account API confirms the main queue uses batch size 10, maximum retries 3, 5-second maximum wait and the configured dead-letter queue; the DLQ has its own consumer.
- The corrected live smoke script now defaults to Step 12, checks path-specific protected-resource and authorization-server discovery, and asserts that an unauthenticated MCP initialize request receives HTTP 401 with a resource-metadata challenge. The build does not execute this live script; it remains a separate verification.
- Still to verify interactively: first-time Step 12 registration, Claude and ChatGPT connection, actual CSV import/status, duplicate delivery, row-level failures, and mid-import membership revocation. Do not tag until these checks and screenshots are complete.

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
