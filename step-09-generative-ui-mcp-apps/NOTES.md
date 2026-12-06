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
- [x] Step 09 Hyperdrive configs provisioned and Worker deployed (Cloudflare build `ce9905c4-5278-4e1a-a9dc-53a687dc8709`, Worker version `7fc89e86-560f-450f-a3ba-297ac72bf2bf`).
- [ ] Live `/mcp` OAuth challenge and authenticated tools/resources verified; public endpoint smoke test remains outstanding.
- [ ] OrdersTable, SalesChart and OrderForm tested in Claude.
- [ ] Same three views and callback tested in ChatGPT.
- [ ] `claude.png` and `chatgpt.png` captured from the actual clients and committed here.

## Required AI client test prompts
Run these in both Claude and ChatGPT after the live endpoint is deployed and connected as an MCP server:

1. **OrdersTable:** "Show me the latest 10 orders for my company. Open the OrdersTable app and let me inspect the order status and totals."
2. **SalesChart:** "Show my company's sales by month for the last 6 months. Open the SalesChart app and explain the trend."
3. **OrderForm + callback:** "Open the OrderForm app so I can create a test order for an existing product. Use a small quantity, submit it, and show me the result." Only submit a clearly marked test order; delete or cancel it afterward if the app supports that safely.

## Bare-minimum screenshots
Capture only after each client visibly renders the live MCP App:
- `claude.png`: one screenshot showing a working Step 09 widget in Claude (prefer OrdersTable or SalesChart).
- `chatgpt.png`: one screenshot showing a working Step 09 widget in ChatGPT (prefer the same widget for comparison).
- If callback execution is not clearly visible in either image, capture one additional screenshot of the successful OrderForm submission result. Do not include credentials, private customer details, or real order data in screenshots.

## Reflection
I learned how separate `ui://` resources connect MCP tools to React interfaces and how the host bridge lets a widget call a server tool.
The hard part was keeping the UI portable while preserving the authenticated tenant boundary; the write remains server-side and the widget never supplies an organization ID.
Next I will test the same flows in both clients and compare their rendering, theming and callback behaviour.
