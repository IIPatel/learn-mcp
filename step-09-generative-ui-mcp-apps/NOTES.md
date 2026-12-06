MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp

# Step 09 — Generative UI with MCP Apps

## What is built
- Three React views are served as separate MCP App resources: `ui://stockroom/orders.html`, `ui://stockroom/sales-chart.html` and `ui://stockroom/order-form.html`.
- `list_orders` opens the OrdersTable; `get_sales_summary` opens the SalesChart; `prepare_order_form` opens the OrderForm.
- The form calls the app-only `create_order` tool through the standard MCP Apps host bridge.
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
- [x] Existing tenant/security suite passed: 67 tests across 9 files.
- [ ] Step 09 Hyperdrive configs provisioned and Worker deployed.
- [ ] Live `/mcp` OAuth challenge and authenticated tools/resources verified.
- [ ] OrdersTable, SalesChart and OrderForm tested in Claude.
- [ ] Same three views and callback tested in ChatGPT.
- [ ] `claude.png` and `chatgpt.png` captured from the actual clients and committed here.

## Suggested client checks
1. "Show me the latest orders for my company."
2. "Show my sales by month as a chart."
3. "Open the order-entry form so I can create an order."

## Reflection
I learned how separate `ui://` resources connect MCP tools to React interfaces and how the host bridge lets a widget call a server tool.
The hard part was keeping the UI portable while preserving the authenticated tenant boundary; the write remains server-side and the widget never supplies an organization ID.
Next I will test the same flows in both clients and compare their rendering, theming and callback behaviour.
