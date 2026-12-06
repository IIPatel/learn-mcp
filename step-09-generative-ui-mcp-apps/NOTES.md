MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp

# Step 09 — Generative UI with MCP Apps

## What is built
- Three React views are served as separate MCP App resources: `ui://stockroom/orders.html`, `ui://stockroom/sales-chart.html` and `ui://stockroom/order-form.html`.
- `list_orders` opens the OrdersTable; `get_sales_summary` opens the SalesChart; `prepare_order_form` opens the OrderForm.
- The form can call the app-only `create_order` tool through the standard MCP Apps host bridge.
- Model-visible tools return structured data and short text fallbacks for clients without widget support.
- The order write uses the authenticated sales repository; tenant identity is resolved server-side and is never accepted from widget input.
- The React bundle is self-contained and uses host theme variables; no external scripts or third-party network requests are required.

## Run locally
```bash
npm install
npm run typecheck  # builds widgets, typechecks and runs tests
npm run deploy
```
Set local-only values in `.dev.vars` using `.dev.vars.example` as a template. Never commit `.dev.vars`.

## Validation status
- [x] React bundle built and static MCP Apps resource/host-bridge checks passed.
- [x] TypeScript typecheck passed.
- [x] Tenant/security suite passed: 67 tests across 9 files.
- [x] Step 09 Cloudflare resources provisioned and Worker deployed.
- [x] Better Auth D1 schema is applied before OAuth discovery/auth traffic; `/oauth2/*` routes are dispatched to Better Auth.
- [x] Claude: OrdersTable rendered with 10 sample orders; SalesChart rendered with 12 monthly groups; OrderForm opened with interactive customer ID, product ID and quantity inputs.
- [x] ChatGPT: React widget rendering captured in the committed client screenshots.
- [x] Screenshots from both clients are committed in this folder.
- [x] No order was submitted and no demo-company data was changed during client validation.
- [ ] The `create_order` write callback was not exercised; no test order was created.

## Client test notes
The Claude checks used the signed-in `Stockroom Demo Company` tenant:
- `list_orders` displayed the latest 10 orders in the interactive table.
- `get_sales_summary` opened the interactive chart with 12 monthly groups.
- `prepare_order_form` opened the interactive form. It accepts customer ID, product ID and quantity; the server validates these against the selected company. The form does not enumerate customer/product choices itself.
- No data was created or changed. The order form was intentionally left unsubmitted.

The ChatGPT screenshots document the MCP App rendering in the custom MCP server client. The callback write path remains untested because submitting an order was not authorized or necessary for the read-only UI checks.

## Reflection
I learned how separate `ui://` resources connect MCP tools to React interfaces and how the host bridge lets a widget call a server tool.
The hard part was keeping the UI portable while preserving the authenticated tenant boundary; the write remains server-side and the widget never supplies an organization ID.
Next I will test the same flows in both clients and compare their rendering, theming and callback behaviour.
