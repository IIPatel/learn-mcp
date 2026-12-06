MCP endpoint: https://learn-mcp-step-09.ipatel-me.workers.dev/mcp

# Step 09 — Generative UI with MCP Apps

## What is built
- Three React views share one self-contained MCP App resource: an orders table, a sales breakdown chart and an order-entry form.
- `list_orders` and `get_sales_summary` are model-visible app tools linked to the shared `ui://stockroom/sales-workspace.html` resource.
- `prepare_order_form` opens the order form. The form calls the app-only `create_order` tool through the standard MCP Apps host bridge.
- Each model-visible tool returns a short text fallback and structured data for the view.
- The order write uses the existing authenticated sales repository; company identity is taken from verified tenant context and is not accepted from widget input.

## Run locally
```bash
npm install
npm run typecheck
npm test
npm run deploy
```
Set local-only values in `.dev.vars` using `.dev.vars.example` as a template. Never commit `.dev.vars`.

## Validation status
- [ ] React bundles build and pass the static MCP Apps checks.
- [ ] TypeScript typecheck and existing tenant/security tests pass.
- [ ] Cloudflare Worker deployment and live `/mcp` endpoint verified.
- [ ] Authenticated OrdersTable, SalesChart and OrderForm tested in Claude.
- [ ] Same three views and callback tested in ChatGPT.
- [ ] `claude.png` and `chatgpt.png` captured from the actual clients and committed here.

## Reflection
I learned how a tool result can select a fixed screen through a `ui://` resource and how the host bridge lets a widget call a server tool.
The hard part was keeping the UI portable while preserving the authenticated tenant boundary; the write remains a server-side operation and the widget never supplies an organization ID.
Next I will test the same flows in both clients and compare their rendering, theming and callback behaviour.
