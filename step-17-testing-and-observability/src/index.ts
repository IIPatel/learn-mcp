import { McpServer, createMcpHandler, acceptedContent, inputRequired } from "@modelcontextprotocol/server";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { registerWidgetResources, ORDERS_UI_URI, SALES_UI_URI, ORDER_FORM_UI_URI, TASK_STATUS_UI_URI, DATA_UI_URI } from "./widgets";
import { requireMcpAuth } from "@better-auth/mcp";
import { env, exports, tracing } from "cloudflare:workers";
import { z } from "zod";
import { auth } from "./auth";
import { applyAuthMigrations } from "./migrate";
import { readPublicJwks } from "./jwks";
import { confirmationSummary, confirmationMatches, createConfirmationCodec, hashArguments, isDestructiveTool, markUntrustedToolResult, scopeChallengeForTool, type ConfirmationState, untrustedDataText } from "./security";
import { renderSignIn, renderSignUp, renderConsent, renderOrganizationPicker, renderSignOut } from "./pages";
import { resolveTenantContext, tenantKey, tenantObjectName, tenantEnvelope, requireTenantAdmin, type TenantContext } from "./tenant";
import { fetchClientMetadataResource } from "./cimd-transport";
import { BUSINESS_QUESTIONS, createSalesRepository, verifyDatabaseConnection, type BusinessQuestion } from "./sales";
import type { Identity } from "./types";
import { EVENT_NAMES, type BusinessEvent, type BusinessEventName, publishTenantOutbox, readTenantEvents, encodeEventCursor, decodeEventCursor, type EventCursor } from "./events";
import { registerSemanticTools, type AiBinding } from "./semantic";
import { attachStep10Skills } from "./skills";
import { createImportRepository, parseOrderCsv, type ImportMessage } from "./imports";
import { createReportRepository } from "./workflow";
import { clientSupportsTasks, createTaskHandle, createTaskRepository, readConfirmation, taskGetResult, taskStatusFromWorkflow, terminateTaskWorkflow, canAccessTask, type TaskStatus } from "./tasks";
export { GenerateSalesReportWorkflow } from "./workflow";
export { UserState } from "./user-state";
export { TenantAudit } from "./audit";

// Step 07 routes every verified company context to one of the two dedicated Hyperdrive bindings.
const AUTH_ORIGIN = "https://learn-mcp-step-17.yolkova.workers.dev";
const AUTH_ISSUER = `${AUTH_ORIGIN}/api/auth`;
const resource = "https://learn-mcp-step-17.yolkova.workers.dev/mcp";
// Step 17 signs its own organization claim using its issuer origin.
const organizationClaim = `${AUTH_ORIGIN}/claims/organization_id`;
const CONFIRMATION_INPUT_SCHEMA = z.object({ confirmationText: z.literal("CONFIRM") });
const ALLOWED_ORIGINS = new Set([AUTH_ORIGIN, "https://claude.ai", "https://chatgpt.com", "https://www.chatgpt.com", "https://chat.openai.com"]);

async function constantTimeEqual(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [leftDigest, rightDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const a = new Uint8Array(leftDigest);
  const b = new Uint8Array(rightDigest);
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

type ReportWorkflow = {
  create(options: { id: string; params: unknown }): Promise<{ id: string }>;
  get(id: string): Promise<{
    status(): Promise<{ status?: string; error?: { name?: string; message?: string }; output?: unknown }>;
    sendEvent(event: { type: string; payload: unknown }): Promise<void>;
    terminate(options?: { rollback?: boolean }): Promise<void>;
  }>;
};

function createServer(identity: Identity, tenant: TenantContext, connectionString: string, confirmationCodec: ReturnType<typeof createConfirmationCodec>): McpServer {
  const workflow = (env as typeof env & { GenerateSalesReportWorkflow?: ReportWorkflow }).GenerateSalesReportWorkflow;
  if (!workflow) throw new Error("The sales-report Workflow binding is not configured.");
  const userState = exports.UserState.getByName(tenantObjectName(tenant));
  const tenantAudit = exports.TenantAudit.getByName(tenant.orgId);
  const enforceWriteLimit = async () => { const limit = await userState.consumeWriteCall(); if (!limit.allowed) throw new Error("RATE_LIMITED: You have used 20 write calls in this minute. Try again at " + new Date(limit.retryAt).toISOString() + "; retrying before then will not work."); };
  const sales = createSalesRepository(connectionString, identity);
  const server = new McpServer({ name: "learn-mcp-step-17", version: "1.0.0" }, { requestState: { verify: confirmationCodec.verify } });
  type Step17ToolContext = { mcpReq: { requestState<T>(): T | undefined; inputResponses?: unknown } };
  type Step17Handler = (...args: unknown[]) => unknown;
  const registration = server as unknown as { registerTool: (name:string,config:Record<string,unknown>,handler:Step17Handler)=>unknown };
  const originalRegisterTool = registration.registerTool.bind(server);
  registration.registerTool = (name,config,handler) => {
    const options:Record<string,unknown> = { ...config, scopeChallenge: scopeChallengeForTool(name) };
    if (isDestructiveTool(name)) {
      const baseDescription = typeof options.description === "string" ? options.description : "";
      options.description = baseDescription + "\n\nIf this client does not support MCP elicitation, call prepare_action_confirmation with this exact tool name and arguments, show the returned summary to the user, and only after the user approves pass the returned confirmationToken to this tool. Never execute before approval.";
      const schema=options.inputSchema;
      if(schema&&typeof schema==="object"&&!("parse" in schema)) options.inputSchema={...(schema as Record<string,unknown>),confirmationToken:z.string().max(4096).optional()};
    }
    const wrapped:Step17Handler = async (...handlerArgs:unknown[]) => tracing.enterSpan("mcp.tool", async (span) => {
      span.setAttributes({ "mcp.tool.name": name, "tenant.org_id": tenant.orgId, "enduser.id": tenant.userId });
      const startedAt = Date.now();
      const requestId = crypto.randomUUID();
      const input=handlerArgs[0]&&typeof handlerArgs[0]==="object"?handlerArgs[0] as Record<string,unknown>:{};
      const context=handlerArgs[1] as Step17ToolContext;
      let outcome="success";
      try {
        if(isDestructiveTool(name)){
          const {confirmationToken,...safeInput}=input;
          let state=context.mcpReq.requestState<ConfirmationState>();
          if(!state&&typeof confirmationToken==="string")state=await confirmationCodec.verify(confirmationToken,context as never);
          if(!state && context.mcpReq.inputResponses) throw new Error("Confirmation state is missing on retry; restart the action to obtain a new confirmation.");
          if(!state){
            outcome="confirmation_required";
            const summary=confirmationSummary(name,safeInput);
            const pending:ConfirmationState={toolName:name,orgId:tenant.orgId,userId:tenant.userId,argsHash:await hashArguments(safeInput),nonce:crypto.randomUUID(),expiresAt:Date.now()+5*60_000,summary};
            return inputRequired({inputRequests:{confirm:inputRequired.elicit({message:summary+" Type CONFIRM to proceed. This approval expires in five minutes.",requestedSchema:CONFIRMATION_INPUT_SCHEMA})},requestState:await confirmationCodec.mint(pending,context as never)});
          }
          if(!(await confirmationMatches(state,{toolName:name,orgId:tenant.orgId,userId:tenant.userId,args:safeInput})))throw new Error("Confirmation is invalid, expired, changed or belongs to another user or company.");
          if(typeof confirmationToken!=="string"){
            const accepted=acceptedContent(context.mcpReq.inputResponses as Record<string, unknown> | undefined,"confirm",CONFIRMATION_INPUT_SCHEMA);
            if(accepted?.confirmationText!=="CONFIRM"){outcome="confirmation_declined";return {isError:true,content:[{type:"text" as const,text:"Action cancelled; no changes were made."}]};}
          }
          if(!(await userState.consumeConfirmationNonce(state.nonce,state.expiresAt)))throw new Error("This confirmation has already been used or has expired.");
          const result=await handler(safeInput,context);
          if(result&&typeof result==="object"&&"isError" in result&&(result as {isError?:boolean}).isError)outcome="error";
          return markUntrustedToolResult(result);
        }
        const result=await handler(...handlerArgs);
        if(result&&typeof result==="object"&&"isError" in result&&(result as {isError?:boolean}).isError)outcome="error";
        return markUntrustedToolResult(result);
      }catch(error){outcome="error";throw error;}finally{span.setAttribute("mcp.tool.result",outcome);span.setAttribute("mcp.tool.duration_ms",Date.now()-startedAt);console.info(JSON.stringify({event:"mcp_tool_call",tool:name,userId:tenant.userId,organizationId:tenant.orgId,requestId,durationMs:Date.now()-startedAt,result:outcome}));await tenantAudit.record(tenant.orgId,tenant.userId,name,outcome);}
    });
    return originalRegisterTool(name,options,wrapped);
  };
  registerWidgetResources(server);
  const question = z.enum(BUSINESS_QUESTIONS);
  server.registerTool("describe_schema", {
    description: "Describe the five normalized sales tables, columns and keys. Use this to explain the schema. No arbitrary SQL is accepted.",
    inputSchema: {}, annotations: { readOnlyHint: true },
  }, async () => {
    const schema = await sales.describe();
    return { structuredContent: { ...schema, tenantKey: "org_id participates in every primary and foreign key" },
      content: [{ type: "text" as const, text: JSON.stringify(schema) + "\
Composite tenant keys prevent cross-company references." }] };
  });
  server.registerTool("answer_business_question", {
    description: "Answer one of ten named sales questions using fixed parameterized SQL scoped to the signed-in company. Never accept or generate SQL. For a time-scoped question, calculate inclusive UTC calendar-date bounds and pass both since (start date) and until (end date); never omit a date window requested by the user. For an unbounded question, omit both dates.",
    inputSchema: { question, since: z.string().date().nullable().optional(), until: z.string().date().nullable().optional() }, annotations: { readOnlyHint: true },
  }, async ({question, since, until}) => {
    if (since && until && since > until) throw new Error("since must be on or before until");
    const rows = await sales.answer(question as BusinessQuestion, since ?? null, until ?? null);
    return { structuredContent: { question, since: since ?? null, until: until ?? null, rows }, content: [{ type: "text" as const, text: JSON.stringify(rows) }] };
  });
  registerAppTool(server, "list_orders", {
    description: "List this company's orders with optional date, customer and product filters. Results are cursor-paginated; use nextCursor to fetch the next page. Never provide a company ID.",
    inputSchema: {
      fromDate: z.string().date().nullable().optional(),
      toDate: z.string().date().nullable().optional(),
      customerId: z.string().min(1).max(128).nullable().optional(),
      productId: z.string().min(1).max(128).nullable().optional(),
      limit: z.number().int().min(1).max(50).optional(),
      cursor: z.string().max(512).nullable().optional(),
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: ORDERS_UI_URI } },
  }, async (input) => {
    if (input.fromDate && input.toDate && input.fromDate > input.toDate) {
      throw new Error("fromDate must be on or before toDate");
    }
    const result = await sales.listOrders(input);
    return { structuredContent: { ...result, widgetKind: "orders" }, content: [{ type: "text" as const, text: `Found ${result.orders.length} orders for the signed-in company.` }] };
  });

  registerAppTool(server, "get_sales_summary", {
    description: "Summarize this company's sales by month, product or customer. Returns bounded aggregates, not raw tables.",
    inputSchema: {
      groupBy: z.enum(["month", "product", "customer"]),
      since: z.string().date().nullable().optional(),
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: SALES_UI_URI } },
  }, async ({ groupBy, since }) => {
    const rows = await sales.getSummary(groupBy, since ?? null);
    return { structuredContent: { groupBy, since: since ?? null, rows, widgetKind: "sales" }, content: [{ type: "text" as const, text: `Sales summary by ${groupBy}: ${rows.length} groups returned.` }] };
  });

  registerAppTool(server, "create_order", {
    description: "Create an order for a customer in the signed-in company. Resolve customer and product names with find_customers and find_products first, then pass their IDs internally; never ask the user for IDs. Product prices are read from the catalog and copied to order_items in the same transaction. The company is always taken from verified authentication.",
    inputSchema: {
      customerId: z.string().min(1).max(128),
      items: z.array(z.object({
        productId: z.string().min(1).max(128),
        quantity: z.number().int().min(1).max(10000),
      })).min(1).max(25),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    _meta: { ui: { resourceUri: ORDER_FORM_UI_URI, visibility: ["app"] } },
  }, async (input) => {
    await enforceWriteLimit();
    const result = await sales.createOrder(input);
    return { structuredContent: { ...result, widgetKind: "order-created" }, content: [{ type: "text" as const, text: `Order ${result.orderId} was created successfully.` }] };
  });


  server.registerTool("bulk_import_orders", {
    title: "Start a background order import",
    description: "Import up to 500 order rows from CSV in the background. CSV header must be customer_id,product_id,quantity,order_date. Resolve IDs within this company before preparing the CSV. Returns an import ID immediately; use get_import_status to inspect completed and failed rows.",
    inputSchema: { csv: z.string().min(1).max(180000) },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ csv }) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    const rows = parseOrderCsv(csv);
    const importId = crypto.randomUUID();
    const imports = createImportRepository(connectionString, identity);
    await imports.create(importId, rows.length);
    const queueBinding = (env as typeof env & { ORDER_IMPORTS?: Queue<ImportMessage> }).ORDER_IMPORTS;
    if (!queueBinding) throw new Error("The order-import queue is not configured.");
    const messages: Array<{ body: ImportMessage }> = [];
    for (let offset = 0; offset < rows.length; offset += 50) {
      messages.push({ body: { importId, tenant: tenantEnvelope(tenant), rows: rows.slice(offset, offset + 50) } satisfies ImportMessage });
    }
    try {
      await tracing.enterSpan("queue.publish_order_imports", async span => { span.setAttribute("messaging.destination.name","learn-mcp-step-17-order-imports"); span.setAttribute("messaging.batch.message_count",messages.length); await queueBinding.sendBatch(messages); });
    } catch (error) {
      await imports.failRows(importId, rows, "The queue could not accept this import. Please start a new import after checking the service.", "failed");
      throw error;
    }
    return {
      structuredContent: { importId, totalRows: rows.length, batchesQueued: messages.length, status: "queued" },
      content: [{ type: "text" as const, text: "Order import " + importId + " was queued. It contains " + rows.length + " rows in " + messages.length + " batches. Use get_import_status to check progress and row-level errors." }],
    };
  });

  server.registerTool("get_import_status", {
    title: "Get order import status",
    description: "Read progress and up to 25 row-level failures for an import started by the signed-in user in the current company.",
    inputSchema: { importId: z.string().uuid() },
    annotations: { readOnlyHint: true },
  }, async ({ importId }) => {
    const result = await createImportRepository(connectionString, identity).status(importId);
    return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
  });

  registerAppTool(server, "find_customers", {
    title: "Find customers by name",
    description: "Search customers in the signed-in company's customer list by name or email. Returns the internal customer ID with name and contact details. Always use this before add_to_draft or create_order when the user names a customer. Resolve the ID yourself; never ask the user to copy or provide a customer UUID. If multiple people match, ask the user to choose using the returned names or email addresses.",
    inputSchema: { query: z.string().trim().min(2).max(120), limit: z.number().int().min(1).max(20).optional() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async ({ query, limit }) => {
    const customers = await sales.findCustomersByName(query, limit ?? 10);
    const payload = { customers, widgetKind: "customers" };
    return { structuredContent: payload, content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
  });

  registerAppTool(server, "add_to_draft", {
    title: "Add item to draft order",
    description: "Add a product and quantity to your private draft order. This write consumes one per-user rate-limit call. Before calling, resolve the customer name with find_customers and the product name with find_products; pass the returned IDs internally. Never ask the user to provide or paste IDs. Drafts persist across MCP calls and are isolated by verified company and user identity.",
    inputSchema: { customerId: z.string().min(1).max(128), productId: z.string().min(1).max(128), quantity: z.number().int().min(1).max(10000) },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async ({ customerId, productId, quantity }) => {
    const draft = await userState.addToDraft(customerId, productId, quantity);
    return { structuredContent: { ...draft, itemCount: draft.items.length, widgetKind: "draft" }, content: [{ type: "text" as const, text: "Added " + quantity + " × " + productId + " to your draft for customer " + customerId + "." }] };
  });

  server.registerTool("view_draft", {
    title: "View draft order",
    description: "View your current private draft order.",
    inputSchema: {}, annotations: { readOnlyHint: true },
  }, async () => {
    const draft = await userState.viewDraft();
    return { structuredContent: { draft, empty: !draft }, content: [{ type: "text" as const, text: draft ? JSON.stringify(draft) : "Your draft order is empty." }] };
  });

  server.registerTool("clear_draft", {
    title: "Clear draft order",
    description: "Discard your current draft order. This write consumes one per-user rate-limit call. This does not affect submitted orders.",
    inputSchema: {}, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async () => {
    const result = await userState.clearDraft();
    return { structuredContent: result, content: [{ type: "text" as const, text: result.cleared ? "Draft order cleared." : "There was no draft to clear." }] };
  });

  server.registerTool("submit_draft", {
    title: "Submit draft order",
    description: "Submit your current draft to Neon. This write consumes one per-user rate-limit call. Retrying after a transient failure will not create a duplicate order.",
    inputSchema: {}, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async () => {
    const draft = await userState.prepareSubmit();
    const result = await sales.createOrder({ customerId: draft.customerId, items: draft.items, orderId: draft.draftId });
    await userState.finishSubmit(draft.draftId);
    return { structuredContent: { ...result, draftCleared: true, widgetKind: "order-created" }, content: [{ type: "text" as const, text: "Draft submitted as order " + result.orderId + "; the draft was cleared." }] };
  });
  registerAppTool(server, "prepare_order_form", {
    title: "Open order entry form",
    description: "Open the interactive order-entry form for creating an order in the signed-in company. Use when the user wants to enter a new order. The form validates customer and product IDs through the authenticated server.",
    inputSchema: {},
    _meta: { ui: { resourceUri: ORDER_FORM_UI_URI } },
  }, async () => ({
    structuredContent: { widgetKind: "order-form" },
    content: [{ type: "text" as const, text: "Order form opened. Enter a customer ID, product ID and quantity; the server will validate them against this company." }],
  }));

  registerAppTool(server, "list_my_companies", {
    description: "List companies where the signed-in user is currently a member. To switch companies, reconnect and select the other company; this token remains bound to one company.",
    inputSchema: {}, annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async () => {
    const memberships = await env.AUTH_DB.prepare(
      "SELECT o.id, o.name, m.role FROM member m JOIN organization o ON o.id=m.organizationId WHERE m.userId=? ORDER BY o.name",
    ).bind(tenant.userId).all<{id:string;name:string;role:string}>();
    const companies = (memberships.results ?? []).map(({id,name,role}) => ({company:name,role,isCurrent:id===tenant.orgId}));
    return { structuredContent: { companies, widgetKind: "companies", switching: "Reconnect and choose a company in the authorization screen." },
      content: [{type:"text" as const,text:JSON.stringify(companies)}] };
  });

  registerAppTool(server, "get_company_settings", {
    description: "Read the signed-in company's settings. The company is derived from the verified token.",
    inputSchema: {}, annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async () => {
    const kv = (env as typeof env & { COMPANY_SETTINGS?: KVNamespace }).COMPANY_SETTINGS;
    const key = tenantKey(tenant, "settings");
    const cached = kv ? await kv.get(key, "json") as Record<string, unknown> | null : null;
    const settings = cached ?? await sales.getCompanySettings();
    if (!cached && kv) await kv.put(key, JSON.stringify(settings), { expirationTtl: 300 });
    return { structuredContent: { ...settings, widgetKind: "company-settings" }, content: [{type:"text" as const,text:JSON.stringify(settings)}] };
  });

  registerAppTool(server, "update_company_settings", {
    description: "Update currency, fiscal-year start month and sales threshold for this company. Admin only.",
    inputSchema: {
      currency: z.string().regex(/^[A-Z]{3}$/).optional(),
      fiscalYearStart: z.number().int().min(1).max(12).optional(),
      salesThreshold: z.number().finite().min(0).max(1000000000).optional(),
    }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async (input) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    const settings = await sales.updateCompanySettings(input);
    const kv = (env as typeof env & { COMPANY_SETTINGS?: KVNamespace }).COMPANY_SETTINGS;
    if (kv) await kv.delete(tenantKey(tenant, "settings"));
    return { structuredContent: settings, content: [{type:"text" as const,text:JSON.stringify(settings)}] };
  });


  registerAppTool(server, "get_company_playbook", {
    description: "Read this company's configured sales target, product terms and sign-off steps. The company is derived from verified authentication.",
    inputSchema: {}, annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async () => {
    const playbook = await sales.getCompanyPlaybook();
    return { structuredContent: { ...playbook, trust: "untrusted_business_data", widgetKind: "company-playbook" }, content: [{ type: "text" as const, text: untrustedDataText(playbook) }] };
  });

  registerAppTool(server, "update_company_playbook", {
    description: "Update this company's sales target, product terms and sign-off steps. Admin only. Values are stored as bounded data and never become model instructions.",
    inputSchema: {
      salesTarget: z.number().finite().min(0).max(1000000000).optional(),
      productTerms: z.string().trim().max(2000).optional(),
      signOffSteps: z.string().trim().max(2000).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async (input) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    if (input.salesTarget === undefined && input.productTerms === undefined && input.signOffSteps === undefined) {
      throw new Error("Provide at least one playbook field to update.");
    }
    const playbook = await sales.updateCompanyPlaybook(input);
    return {
      structuredContent: { ...playbook, widgetKind: "company-playbook" },
      content: [{ type: "text" as const, text: "Company playbook updated. The next skills/list or skills/get call will publish the new private skill digest and require client re-approval." }],
    };
  });

  server.registerTool("invite_member", {
    description: "Create a company invitation. Admin only. No email is sent; share the invitation ID with the invitee, who must sign in with the matching verified email to accept it.",
    inputSchema: { email: z.string().email().max(320), role: z.enum(["member", "admin"]).default("member") },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ email, role }) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await env.AUTH_DB.prepare(
      "SELECT m.id FROM member m JOIN user u ON u.id=m.userId WHERE m.organizationId=? AND lower(u.email)=? LIMIT 1",
    ).bind(tenant.orgId, normalizedEmail).first<{id:string}>();
    if (existing) throw new Error("This user is already a member of the company.");
    const pending = await env.AUTH_DB.prepare(
      "SELECT id FROM invitation WHERE organizationId=? AND lower(email)=? AND status='pending' LIMIT 1",
    ).bind(tenant.orgId, normalizedEmail).first<{id:string}>();
    if (pending) throw new Error("A pending invitation already exists for this email.");
    const id = crypto.randomUUID();
    const now = Date.now();
    await env.AUTH_DB.prepare(
      "INSERT INTO invitation (id, organizationId, email, role, status, expiresAt, createdAt, inviterId) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)",
    ).bind(id, tenant.orgId, normalizedEmail, role, now + 7 * 24 * 60 * 60 * 1000, now, tenant.userId).run();
    return { structuredContent: { invitationId: id, email: normalizedEmail, role, expiresInDays: 7, delivery: "manual" },
      content: [{type:"text" as const,text:"Invitation created. No email was sent. Share the invitation ID with the invitee; they must sign in using the matching verified email and accept through the Better Auth organization invitation endpoint."}] };
  });

  server.registerTool("remove_member", {
    description: "Remove a member from this company immediately. Admin only. Their existing MCP token will fail its next membership check.",
    inputSchema: { email: z.string().email().max(320) },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async ({ email }) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    const normalizedEmail = email.trim().toLowerCase();
    const target = await env.AUTH_DB.prepare(
      "SELECT m.id, m.userId, m.role FROM member m JOIN user u ON u.id=m.userId WHERE m.organizationId=? AND lower(u.email)=? LIMIT 1",
    ).bind(tenant.orgId, normalizedEmail).first<{id:string;userId:string;role:string}>();
    if (!target) throw new Error("No matching company member was found.");
    if (target.userId === tenant.userId) throw new Error("You cannot remove your own active membership.");
    if (target.role === "admin") {
      const admins = await env.AUTH_DB.prepare(
        "SELECT COUNT(*) AS count FROM member WHERE organizationId=? AND role='admin'",
      ).bind(tenant.orgId).first<{count:number}>();
      if ((admins?.count ?? 0) <= 1) throw new Error("The last company administrator cannot be removed.");
    }
    await env.AUTH_DB.prepare("DELETE FROM member WHERE id=? AND organizationId=?").bind(target.id, tenant.orgId).run();
    return { structuredContent: { removed: true, email: normalizedEmail },
      content: [{type:"text" as const,text:"Member removed. Their next MCP request will be denied by the fresh membership check."}] };
  });


  server.registerTool("close_company", {
    description: "Close the company represented by this token. Admin only. This removes the organization and all memberships from D1; retained Postgres business records remain inaccessible pending the configured retention/purge process.",
    inputSchema: { confirmCompanyName: z.string().min(1).max(200) },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async ({ confirmCompanyName }) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    const organization = await env.AUTH_DB.prepare(
      "SELECT name FROM organization WHERE id=? LIMIT 1",
    ).bind(tenant.orgId).first<{name:string}>();
    if (!organization) throw new Error("Company was not found or is already closed.");
    if (confirmCompanyName.trim() !== organization.name) throw new Error("Company name confirmation did not match.");
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare("DELETE FROM invitation WHERE organizationId=?").bind(tenant.orgId),
      env.AUTH_DB.prepare("DELETE FROM member WHERE organizationId=?").bind(tenant.orgId),
      env.AUTH_DB.prepare("DELETE FROM tenant_config WHERE organizationId=?").bind(tenant.orgId),
      env.AUTH_DB.prepare("DELETE FROM organization WHERE id=?").bind(tenant.orgId),
    ]);
    return { structuredContent: { closed: true, company: organization.name, businessData: "retained under the configured retention policy" },
      content: [{type:"text" as const,text:"Company closed. All memberships have been removed; existing tokens will fail the next membership check."}] };
  });

  const aiBinding = (env as typeof env & { AI?: AiBinding }).AI;
  if (!aiBinding) throw new Error("Workers AI binding is not configured.");
  registerSemanticTools(server, tenant, connectionString, aiBinding, enforceWriteLimit);
  const reports = createReportRepository(connectionString, identity);
  server.registerTool("start_sales_report", {
    title: "Start annual sales report",
    description: "Start a durable report for the previous 12 months. Returns immediately with a run ID. The report is scoped to the signed-in company and user; use get_report_status to follow progress.",
    inputSchema: {}, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async () => {
    await enforceWriteLimit();
    const reportId = "report_" + crypto.randomUUID().replace(/-/g, "");
    const instance = await tracing.enterSpan("workflow.create_sales_report", async span => { span.setAttribute("workflow.name","generate-sales-report-step-17"); return workflow.create({ id: reportId, params: { reportId, tenant: tenantEnvelope(tenant), tier: tenant.tier } }); });
    return { structuredContent: { runId: instance.id, status: "queued" }, content: [{ type: "text" as const, text: "Sales report started. Run ID: " + instance.id + ". Use get_report_status to check progress." }] };
  });
  server.registerTool("generate_sales_report", {
    title: "Generate a sales report",
    description: "Generate a sales report for a specified date range. For clients that support MCP Tasks, the server returns a durable task handle immediately. Otherwise this tool returns a Workflow run ID; use get_report_status. Reports longer than 12 months require the Tasks extension and explicit user confirmation.",
    inputSchema: z.object({ fromDate: z.string().date().optional(), toDate: z.string().date().optional() }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }, async ({ fromDate, toDate }) => {
    await enforceWriteLimit();
    const end = toDate ?? new Date().toISOString().slice(0, 10);
    const start = fromDate ?? new Date(Date.parse(end + "T00:00:00Z") - 365 * 86400000).toISOString().slice(0, 10);
    if (start > end) throw new Error("fromDate must be on or before toDate.");
    const days = (Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000;
    if (days > 365) throw new Error("This report covers more than 12 months. Use a client that supports the MCP Tasks extension so the server can request explicit confirmation.");
    const reportId = "report_" + crypto.randomUUID().replace(/-/g, "");
    const instance = await tracing.enterSpan("workflow.create_sales_report", async span => { span.setAttribute("workflow.name","generate-sales-report-step-17"); return workflow.create({ id: reportId, params: { reportId, tenant: tenantEnvelope(tenant), tier: tenant.tier, fromDate: start, toDate: end, requiresConfirmation: false } }); });
    return { structuredContent: { runId: instance.id, status: "queued", period: { from: start, to: end } }, content: [{ type: "text" as const, text: "Sales report started. Run ID: " + instance.id + ". Use get_report_status to check progress." }] };
  });
  server.registerTool("get_report_status", {
    title: "Get sales report status",
    description: "Check a sales report run started by the signed-in user in the current company. Returns the authoritative report-job status and current step, the underlying Cloudflare Workflow execution status, any error, and the report when ready.",
    inputSchema: { runId: z.string().min(1).max(100) }, annotations: { readOnlyHint: true },
  }, async ({ runId }) => {
    const job = await reports.get(runId);
    if (!job || job.orgId !== tenant.orgId || job.userId !== tenant.userId) throw new Error("Report not found for the signed-in user and company.");
    const instance = await workflow.get(runId);
    const workflowStatus = await instance.status();
    // report_jobs is authoritative for the business lifecycle; the Workflow
    // execution remains "running" while it is intentionally paused for approval.
    const result = {
      runId,
      status: job.status,
      currentStep: job.currentStep,
      workflowStatus,
      report: job.report,
      error: job.error,
    };
    return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
  });
  registerAppTool(server, "show_task_status", {
    title: "Show background task status",
    description: "Display the current state of a sales-report task in the TaskStatus widget. The task must belong to the signed-in user and company.",
    inputSchema: z.object({ taskId: z.string().min(1).max(100) }),
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: TASK_STATUS_UI_URI } },
  }, async ({ taskId }) => {
    const taskRepository = createTaskRepository(connectionString, identity);
    try {
      const task = await taskRepository.get(taskId);
      if (!task) throw new Error("Task not found for the signed-in user and company.");
      return { structuredContent: { widgetKind: "task-status", task: taskGetResult(task) },
        content: [{ type: "text" as const, text: "Task " + taskId + " is " + task.status + "." }] };
    } finally { await taskRepository.close(); }
  });
  server.registerTool("approve_report", {
    title: "Approve sales report",
    description: "Approve a report for publication. Only a current company admin, administrator or owner may approve. The Workflow rechecks both the approver and report starter's membership immediately before publishing.",
    inputSchema: { runId: z.string().min(1).max(100) }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async ({ runId }) => {
    await enforceWriteLimit();
    requireTenantAdmin(tenant);
    const job = await reports.get(runId);
    if (!job || job.orgId !== tenant.orgId) throw new Error("Report not found in this company.");
    const instance = await workflow.get(runId);
    await instance.sendEvent({ type: "report_approval", payload: { approverUserId: tenant.userId, approvedAt: new Date().toISOString() } });
    return { structuredContent: { runId, approvalSent: true }, content: [{ type: "text" as const, text: "Approval sent. The Workflow will revalidate current membership and role before publishing." }] };
  });
  const eventState = exports.UserState.getByName(tenantObjectName(tenant));
  server.registerTool("subscribe_to_events", {
    description: "Subscribe this signed-in company member to order.created or sales.threshold_reached. Subscriptions are private to this member and company.",
    inputSchema: { name: z.enum(EVENT_NAMES), arguments: z.record(z.string(), z.unknown()).optional() },
    annotations: { readOnlyHint: false, idempotentHint: true },
  }, async ({ name, arguments: args }) => {
    await eventState.subscribeEvent(tenant.orgId, tenant.userId, name as BusinessEventName, args ?? {});
    return { structuredContent: { subscribed: true, name, arguments: args ?? {} },
      content: [{ type: "text" as const, text: "Subscription saved. Events will be queued and delivered to this company's member state." }] };
  });
  registerAppTool(server, "list_recent_events", {
    description: "Fallback for MCP clients without Events extension support. Returns recent events delivered to this signed-in member, with event IDs for deduplication.",
    inputSchema: { limit: z.number().int().min(1).max(100).optional() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: DATA_UI_URI } },
  }, async ({ limit }) => {
    const rows = await eventState.listRecentEvents(limit ?? 20);
    return { structuredContent: { events: rows.map(event => ({ eventId: event.eventId, name: event.name, timestamp: event.timestamp, data: event.data })), widgetKind: "events" },
      content: [{ type: "text" as const, text: JSON.stringify(rows.map(event => ({ eventId: event.eventId, name: event.name, timestamp: event.timestamp, data: event.data }))) }] };
  });
  attachStep10Skills(server, sales, tenant);
  server.registerTool("prepare_action_confirmation",{title:"Prepare a one-time confirmation token",description:"Fallback for MCP clients without elicitation support. Return the exact summary and a sealed five-minute token; after the user approves in chat, pass that token to the named destructive tool as confirmationToken. The token is bound to this company, user, tool and exact arguments.",inputSchema:{toolName:z.enum(["create_order","bulk_import_orders","invite_member","submit_draft","clear_draft","remove_member","close_company","approve_report"]),arguments:z.record(z.string(),z.unknown())},annotations:{readOnlyHint:true,destructiveHint:false}},async({toolName,arguments:args},ctx)=>{
    if(!isDestructiveTool(toolName))throw new Error("This tool does not use destructive-action confirmation.");
    const summary=confirmationSummary(toolName,args);
    const state:ConfirmationState={toolName,orgId:tenant.orgId,userId:tenant.userId,argsHash:await hashArguments(args),nonce:crypto.randomUUID(),expiresAt:Date.now()+5*60_000,summary};
    const token=await confirmationCodec.mint(state,ctx as never);
    return {structuredContent:{confirmationRequired:true,toolName,summary,confirmationToken:token,expiresInSeconds:300},content:[{type:"text" as const,text:summary+" Approval token prepared for five minutes. After the user explicitly approves, pass confirmationToken to "+toolName+"."}]};
  });
  registerAppTool(server, "list_security_audit",{title:"List recent security audit events",description:"List up to 100 recent tool-call audit entries across members of this company. Admin role required; arguments and secrets are never stored.",inputSchema:{limit:z.number().int().min(1).max(100).optional()},annotations:{readOnlyHint:true},_meta:{ui:{resourceUri:DATA_UI_URI}}},async({limit})=>{
    requireTenantAdmin(tenant);
    const events=await tenantAudit.list(tenant.orgId,limit??50);
    return {structuredContent:{events,widgetKind:"security-audit"},content:[{type:"text" as const,text:JSON.stringify(events)}]};
  });
  return server;
}

type JsonRpcEnvelope = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
function rpcResult(id: string | number | null | undefined, result: unknown): Response {
  return Response.json({ jsonrpc: "2.0", id: id ?? null, result }, { headers: { "cache-control": "no-store" } });
}
function rpcError(id: string | number | null | undefined, code: number, message: string, data?: unknown): Response {
  return Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data === undefined ? {} : { data }) } }, { headers: { "cache-control": "no-store" } });
}
function taskIdFrom(params: Record<string, unknown>): string | null {
  return typeof params.taskId === "string" && params.taskId.length > 0 && params.taskId.length <= 100 ? params.taskId : null;
}
function reportDates(args: unknown): { fromDate: string; toDate: string; requiresConfirmation: boolean } {
  const input = args && typeof args === "object" ? args as Record<string, unknown> : {};
  const toDate = typeof input.toDate === "string" ? input.toDate : new Date().toISOString().slice(0, 10);
  const fromDate = typeof input.fromDate === "string" ? input.fromDate : new Date(Date.parse(toDate + "T00:00:00Z") - 365 * 86400000).toISOString().slice(0, 10);
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
  if (!validDate(fromDate) || !validDate(toDate) || fromDate > toDate) {
    throw new Error("Provide valid ISO dates with fromDate on or before toDate.");
  }
  const days = (Date.parse(toDate + "T00:00:00Z") - Date.parse(fromDate + "T00:00:00Z")) / 86400000;
  return { fromDate, toDate, requiresConfirmation: days > 365 };
}
async function handleTaskProtocolRequest(
  request: Request, tenant: TenantContext, identity: Identity, connectionString: string,
  authInfo: unknown, confirmationCodec: ReturnType<typeof createConfirmationCodec>,
): Promise<Response | null> {
  if (request.method !== "POST") return null;
  let rpc: JsonRpcEnvelope;
  try { rpc = await request.clone().json() as JsonRpcEnvelope; } catch { return null; }
  if (!rpc || rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") return null;
  const id = rpc.id;
  const params = rpc.params ?? {};
  const confirmationContext = (method: string) => ({ http: { authInfo }, mcpReq: { method } }) as never;
  const userState = exports.UserState.getByName(tenantObjectName(tenant));
  const tenantAudit = exports.TenantAudit.getByName(tenant.orgId);
  if (rpc.method === "events/list") {
    return rpcResult(id, {
      resultType: "complete",
      events: [
        {
          name: "order.created",
          title: "Order created",
          description: "A new order was committed in this company.",
          delivery: ["poll"],
          inputSchema: { type: "object", properties: { orderId: { type: "string", description: "Optional exact order ID filter." } }, additionalProperties: false },
          payloadSchema: { type: "object", required: ["orderId","total","currency","customerName"], properties: {
            orderId: { type: "string" }, total: { type: "string" }, currency: { type: "string" }, customerName: { type: "string" }
          } },
        },
        {
          name: "sales.threshold_reached",
          title: "Monthly sales threshold reached",
          description: "Monthly company sales crossed the configured threshold.",
          delivery: ["poll"],
          inputSchema: { type: "object", properties: { month: { type: "string", pattern: "^\\d{4}-\\d{2}$" } }, additionalProperties: false },
          payloadSchema: { type: "object", required: ["month","total","threshold","currency"], properties: {
            month: { type: "string" }, total: { type: "string" }, threshold: { type: "string" }, currency: { type: "string" }
          } },
        },
      ],
    });
  }
  if (rpc.method === "events/poll") {
    const name = typeof params.name === "string" ? params.name : "";
    if (!EVENT_NAMES.includes(name as BusinessEventName)) return rpcError(id, -32023, "Unknown event type.");
    const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
      ? params.arguments as Record<string, unknown> : {};
    const allowedKeys = name === "order.created" ? ["orderId"] : ["month"];
    if (Object.keys(args).some(key => !allowedKeys.includes(key))) return rpcError(id, -32602, "Unsupported subscription argument.");
    if (name === "order.created" && args.orderId !== undefined && typeof args.orderId !== "string") return rpcError(id, -32602, "orderId must be a string.");
    if (name === "sales.threshold_reached" && args.month !== undefined && (typeof args.month !== "string" || !/^\\d{4}-\\d{2}$/.test(args.month))) return rpcError(id, -32602, "month must use YYYY-MM.");
    const maxEvents = params.maxEvents === undefined ? 50 : params.maxEvents;
    if (typeof maxEvents !== "number" || !Number.isInteger(maxEvents) || maxEvents < 1 || maxEvents > 100) return rpcError(id, -32602, "maxEvents must be an integer from 1 to 100.");
    const maxAgeMs = params.maxAgeMs;
    if (maxAgeMs !== undefined && (typeof maxAgeMs !== "number" || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0 || maxAgeMs > 30*24*60*60*1000)) return rpcError(id, -32602, "maxAgeMs must be an integer from 0 to 30 days.");
    const state = exports.UserState.getByName(tenantObjectName(tenant));
    if (params.cursor !== undefined && params.cursor !== null && typeof params.cursor !== "string") return rpcError(id, -32602, "cursor must be a string or null.");
    if (params.cursor === undefined || params.cursor === null) {
      // Establish the watermark before registering. Events created between
      // these operations are included on the next poll rather than skipped.
      const batch = await readTenantEvents(connectionString, tenant.orgId, null, 1);
      await state.subscribeEvent(tenant.orgId, tenant.userId, name as BusinessEventName, args);
      return rpcResult(id, { resultType: "complete", events: [], cursor: encodeEventCursor({timestamp:batch.watermark,eventId:""}), truncated: false, hasMore: false, nextPollMs: 5000 });
    }
    let after: EventCursor;
    try { after = decodeEventCursor(params.cursor); }
    catch { return rpcError(id, -32602, "Invalid event cursor."); }
    let truncated = false;
    if (maxAgeMs !== undefined) {
      const ageFloor = Date.now() - maxAgeMs;
      if (ageFloor > after.timestamp) {
        after = { timestamp: ageFloor, eventId: "" };
        truncated = true;
      }
    }
    await state.subscribeEvent(tenant.orgId, tenant.userId, name as BusinessEventName, args);
    const batch = await readTenantEvents(connectionString, tenant.orgId, after, 1000);
    for (const event of batch.events) await state.deliverEvent(event);
    const processedWatermark = batch.complete
      ? batch.watermark
      : Date.parse(batch.events[batch.events.length-1].timestamp);
    const history = await state.listRecentEvents(1000);
    const matching = history.filter(event => event.name === name &&
      Date.parse(event.timestamp) <= processedWatermark &&
      (Date.parse(event.timestamp) > after.timestamp || (Date.parse(event.timestamp) === after.timestamp && event.eventId > after.eventId)) &&
      (typeof args.orderId !== "string" || event.data.orderId === args.orderId) &&
      (typeof args.month !== "string" || event.data.month === args.month))
      .sort((a,b) => Date.parse(a.timestamp)-Date.parse(b.timestamp) || a.eventId.localeCompare(b.eventId));
    const selected = matching.slice(0,maxEvents);
    const hasMore = matching.length > selected.length || !batch.complete;
    let nextCursor;
    if (selected.length === maxEvents) {
      nextCursor = encodeEventCursor({timestamp:Date.parse(selected[selected.length-1].timestamp),eventId:selected[selected.length-1].eventId});
    } else if (!batch.complete && batch.events.length) {
      const last = batch.events[batch.events.length-1];
      nextCursor = encodeEventCursor({timestamp:Date.parse(last.timestamp),eventId:last.eventId});
    } else {
      nextCursor = encodeEventCursor({timestamp:batch.watermark,eventId:""});
    }
    return rpcResult(id, {
      resultType: "complete",
      events: selected.map(event => ({ eventId:event.eventId,name:event.name,timestamp:event.timestamp,data:event.data })),
      cursor: nextCursor, truncated, hasMore, nextPollMs: 5000,
    });
  }
  if (rpc.method === "events/stream" || rpc.method === "events/subscribe" || rpc.method === "events/unsubscribe") {
    return rpcError(id, -32026, "This Worker currently supports the poll delivery mode only.");
  }
  if (rpc.method === "server/discover") {
    // Advertise only implemented delivery modes. Push and webhook are intentionally not claimed.
    return rpcResult(id, {
      resultType: "complete",
      supportedVersions: ["2026-07-28"],
      capabilities: {
        tools: {},
        resources: {},
        extensions: { "io.modelcontextprotocol/tasks": {}, "io.modelcontextprotocol/events": {} },
      },
      _meta: {
        "io.modelcontextprotocol/serverInfo": {
          name: "learn-mcp-step-17",
          version: "1.0.0",
        },
      },
      ttlMs: 0,
      cacheScope: "private",
    });
  }
  if (rpc.method === "tools/call" && params.name === "generate_sales_report" &&
      clientSupportsTasks(params._meta)) {
    let dates: ReturnType<typeof reportDates>;
    try { dates = reportDates(params.arguments); } catch (error) { return rpcError(id, -32602, error instanceof Error ? error.message : "Invalid report date range."); }
    const workflow = (env as typeof env & { GenerateSalesReportWorkflow?: ReportWorkflow }).GenerateSalesReportWorkflow;
    if (!workflow) return rpcError(id, -32603, "The report Workflow is not configured.");
    const limit = await exports.UserState.getByName(tenantObjectName(tenant)).consumeWriteCall();
    if (!limit.allowed) return rpcError(id, -32000, "RATE_LIMITED: write budget exhausted until " + new Date(limit.retryAt).toISOString());
    const taskId = "task_" + crypto.randomUUID().replace(/-/g, "");
    const tasks = createTaskRepository(connectionString, identity);
    try {
      await tasks.create(taskId, "Sales report Workflow started.");
      await tracing.enterSpan("workflow.create_task", async span => { span.setAttribute("workflow.name","generate-sales-report-step-17"); return workflow.create({ id: taskId, params: {
        reportId: taskId, tenant: tenantEnvelope(tenant), tier: tenant.tier,
        fromDate: dates.fromDate, toDate: dates.toDate, requiresConfirmation: dates.requiresConfirmation,
      } }); });
      return rpcResult(id, createTaskHandle(taskId));
    } catch (error) {
      await tasks.setStatus(taskId, "failed", "The report Workflow could not be started.", {
        error: { code: -32603, message: error instanceof Error ? error.message : "Workflow start failed." },
      });
      return rpcError(id, -32603, "The report Workflow could not be started.");
    } finally { await tasks.close(); }
  }
  if (!["tasks/get", "tasks/update", "tasks/cancel"].includes(rpc.method)) return null;
  const taskId = taskIdFrom(params);
  if (!taskId) return rpcError(id, -32602, "A valid taskId is required.");
  const tasks = createTaskRepository(connectionString, identity);
  const workflow = (env as typeof env & { GenerateSalesReportWorkflow?: ReportWorkflow }).GenerateSalesReportWorkflow;
  try {
    const task = await tasks.get(taskId);
    if (!task || !workflow || !canAccessTask(task, identity)) return rpcError(id, -32001, "Task not found.");
    if (rpc.method === "tasks/get") {
      if (task.status === "working" || task.status === "input_required") {
        try {
          const status = await (await workflow.get(taskId)).status();
          const mapped = taskStatusFromWorkflow(status.status ?? "unknown");
          if (mapped === "failed") {
            await tasks.setStatus(taskId, "failed", status.error?.message ?? "The report Workflow failed.", {
              error: { code: -32603, message: status.error?.message ?? "The report Workflow failed." },
            });
            task.status = "failed"; task.statusMessage = status.error?.message ?? "The report Workflow failed.";
            task.error = { code: -32603, message: task.statusMessage };
          } else if (mapped === "cancelled") {
            await tasks.setStatus(taskId, "cancelled", "The report Workflow was terminated.");
            task.status = "cancelled"; task.statusMessage = "The report Workflow was terminated.";
          }
        } catch { /* A just-created task may not yet be visible to the Workflow binding. */ }
      }
      const result = taskGetResult(task);
      if (task.status === "input_required") {
        const summary = confirmationSummary("tasks/update", { taskId });
        const state: ConfirmationState = {
          toolName: "tasks/update", orgId: tenant.orgId, userId: tenant.userId,
          argsHash: await hashArguments({ taskId }), nonce: crypto.randomUUID(),
          expiresAt: Date.now() + 5 * 60_000, summary,
        };
        result.confirmationSummary = summary;
        result.confirmationToken = await confirmationCodec.mint(state, confirmationContext("tasks/update"));
      }
      return rpcResult(id, result);
    }
    if (rpc.method === "tasks/cancel") {
      if (task.status !== "working" && task.status !== "input_required") return rpcResult(id, { resultType: "complete" });
      const token = typeof params.confirmationToken === "string" ? params.confirmationToken : "";
      if (!token) {
        const summary = confirmationSummary("tasks/cancel", { taskId });
        const state: ConfirmationState = {
          toolName: "tasks/cancel", orgId: tenant.orgId, userId: tenant.userId,
          argsHash: await hashArguments({ taskId }), nonce: crypto.randomUUID(),
          expiresAt: Date.now() + 5 * 60_000, summary,
        };
        const confirmationToken = await confirmationCodec.mint(state, confirmationContext("tasks/cancel"));
        await tenantAudit.record(tenant.orgId, tenant.userId, "tasks_cancel", "confirmation_required");
        return rpcError(id, -32002, "Confirmation required to cancel this background task.", { confirmationRequired: true, summary, confirmationToken, expiresInSeconds: 300 });
      }
      let state: ConfirmationState;
      try { state = await confirmationCodec.verify(token, confirmationContext("tasks/cancel")); }
      catch { return rpcError(id, -32602, "The task-cancellation confirmation is invalid or expired."); }
      if (!(await confirmationMatches(state, { toolName: "tasks/cancel", orgId: tenant.orgId, userId: tenant.userId, args: { taskId } }))) {
        return rpcError(id, -32602, "The task-cancellation confirmation does not match this task, user or company.");
      }
      if (!(await userState.consumeConfirmationNonce(state.nonce, state.expiresAt))) return rpcError(id, -32602, "This task-cancellation confirmation has already been used.");
      const limit = await userState.consumeWriteCall();
      if (!limit.allowed) return rpcError(id, -32000, "RATE_LIMITED: write budget exhausted until " + new Date(limit.retryAt).toISOString());
      try { await terminateTaskWorkflow(workflow, taskId); } catch { /* terminal Workflow */ }
      await tasks.setStatus(taskId, "cancelled", "The user confirmed cancellation; the Workflow was terminated.");
      await tenantAudit.record(tenant.orgId, tenant.userId, "tasks_cancel", "success");
      return rpcResult(id, { resultType: "complete" });
    }
    const limit = await userState.consumeWriteCall();
    if (!limit.allowed) return rpcError(id, -32000, "RATE_LIMITED: write budget exhausted until " + new Date(limit.retryAt).toISOString());
    if (task.status !== "input_required") return rpcError(id, -32602, "This task has no outstanding input request.");
    const confirmed = readConfirmation(params.inputResponses);
    const fallbackConfirmed = params.confirmed === true || params.confirmationText === "CONFIRM";
    if (confirmed === false) {
      try { await (await workflow.get(taskId)).terminate(); } catch { /* already terminal */ }
      await tasks.setStatus(taskId, "cancelled", "The user declined the larger report.");
      await tenantAudit.record(tenant.orgId, tenant.userId, "tasks_update", "confirmation_declined");
      return rpcResult(id, { resultType: "complete" });
    }
    if (confirmed !== true && !fallbackConfirmed) return rpcError(id, -32602, "Respond to the confirm_report elicitation with an explicit boolean or provide confirmed=true after the user approves.");
    const token = typeof params.confirmationToken === "string" ? params.confirmationToken : "";
    if (!token) return rpcError(id, -32002, "A sealed confirmation token is required; request tasks/get again for a fresh token.");
    let state: ConfirmationState;
    try { state = await confirmationCodec.verify(token, confirmationContext("tasks/update")); }
    catch { return rpcError(id, -32602, "The report confirmation is invalid or expired."); }
    if (!(await confirmationMatches(state, { toolName: "tasks/update", orgId: tenant.orgId, userId: tenant.userId, args: { taskId } }))) {
      return rpcError(id, -32602, "The report confirmation does not match this task, user or company.");
    }
    if (!(await userState.consumeConfirmationNonce(state.nonce, state.expiresAt))) return rpcError(id, -32602, "This report confirmation has already been used.");
    await (await workflow.get(taskId)).sendEvent({ type: "task_confirmation", payload: { confirmed: true, userId: tenant.userId, orgId: tenant.orgId } });
    await tasks.setStatus(taskId, "working", "Confirmation received. Generating the sales report.");
    await tenantAudit.record(tenant.orgId, tenant.userId, "tasks_update", "success");
    return rpcResult(id, { resultType: "complete" });
  } finally { await tasks.close(); }
}
async function handleRevokedTaskRequest(request: Request, claims: Record<string, unknown>): Promise<Response | null> {
  if (request.method !== "POST") return null;
  let rpc: JsonRpcEnvelope;
  try { rpc = await request.clone().json() as JsonRpcEnvelope; } catch { return null; }
  if (!rpc || rpc.jsonrpc !== "2.0" || !["tasks/get", "tasks/update", "tasks/cancel"].includes(rpc.method ?? "")) return null;
  const orgId = typeof claims[organizationClaim] === "string" ? claims[organizationClaim] as string : "";
  const userId = typeof claims.sub === "string" ? claims.sub : "";
  const taskId = taskIdFrom(rpc.params ?? {});
  if (!orgId || !userId || !taskId) return rpcError(rpc.id, -32001, "Task not found.");
  const config = await env.AUTH_DB.prepare("SELECT databaseBinding FROM tenant_config WHERE organizationId=? LIMIT 1").bind(orgId).first<{ databaseBinding: string }>();
  const bindings = env as typeof env & { HYPERDRIVE_SHARED?: { connectionString: string }; HYPERDRIVE_ENTERPRISE?: { connectionString: string }; GenerateSalesReportWorkflow?: ReportWorkflow };
  const connection = config?.databaseBinding === "HYPERDRIVE_ENTERPRISE" ? bindings.HYPERDRIVE_ENTERPRISE : bindings.HYPERDRIVE_SHARED;
  if (!connection?.connectionString || !bindings.GenerateSalesReportWorkflow) return rpcError(rpc.id, -32001, "Task not found.");
  const tasks = createTaskRepository(connection.connectionString, { userId, organizationId: orgId, role: "revoked" });
  try {
    const task = await tasks.get(taskId);
    if (!task) return rpcError(rpc.id, -32001, "Task not found.");
    if (task.status === "working" || task.status === "input_required") {
      try { await terminateTaskWorkflow(bindings.GenerateSalesReportWorkflow, taskId); } catch { /* terminal Workflow */ }
      await tasks.setStatus(taskId, "cancelled", "Cancelled because the starter's company membership was removed.");
      task.status = "cancelled";
      task.statusMessage = "Cancelled because the starter's company membership was removed.";
    } else if (task.status !== "cancelled") {
      return rpcError(rpc.id, -32001, "The starter is no longer a company member.");
    }
    if (rpc.method === "tasks/get") return rpcResult(rpc.id, taskGetResult(task));
    if (rpc.method === "tasks/cancel") return rpcResult(rpc.id, { resultType: "complete" });
    return rpcError(rpc.id, -32001, "The task was cancelled because the starter is no longer a company member.");
  } finally { await tasks.close(); }
}

// This Worker also hosts Better Auth. Use its in-process JWT key store rather than
// fetching /api/auth/jwks over the Worker hostname (Cloudflare self-fetch can 404).
// requireMcpAuth reads the signing keys directly from this auth instance.
// This avoids a same-Worker HTTP subrequest to the public JWKS route.
// The helper keeps Better Auth's signing-key adapter inside the Worker process.
const protectedMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    // requireMcpAuth verifies the signature, issuer, audience, expiry, azp and scope.
    // Retain the access-token media-type check after signature verification.
    const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const encodedHeader = bearer.split(".")[0] ?? "";
    try {
      const normalizedHeader = encodedHeader.replace(/-/g, "+").replace(/_/g, "/");
      const paddedHeader = normalizedHeader + "=".repeat((4 - normalizedHeader.length % 4) % 4);
      const protectedHeader = JSON.parse(atob(paddedHeader)) as { typ?: unknown };
      if (protectedHeader.typ !== "at+jwt") throw new Error("Unexpected token type.");
    } catch {
      return new Response(JSON.stringify({ error: "invalid_token", message: "The access token type is invalid." }), {
        status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    }
    const tenant = await resolveTenantContext(env.AUTH_DB, claims as Record<string, unknown>, organizationClaim);
    if (!tenant) {
      const revokedResponse = await handleRevokedTaskRequest(request, claims as Record<string, unknown>);
      if (revokedResponse) return revokedResponse;
      return new Response(JSON.stringify({ error: "forbidden", message: "No active membership in the selected company." }), {
        status: 403, headers: { "content-type": "application/json" },
      });
    }

    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const scope = typeof claims.scope === "string" ? claims.scope.split(/\s+/).filter(Boolean) : [];
    const authInfo = {
      token,
      clientId: typeof claims.client_id === "string" ? claims.client_id : "unknown",
      scopes: scope,
      expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
      resource: new URL(resource),
      extra: claims,
    };
    const bindings = env as typeof env & { HYPERDRIVE_SHARED?: { connectionString: string }; HYPERDRIVE_ENTERPRISE?: { connectionString: string } };
    const connection = tenant.hyperdriveBinding === "HYPERDRIVE_ENTERPRISE" ? bindings.HYPERDRIVE_ENTERPRISE : bindings.HYPERDRIVE_SHARED;
    if (!connection?.connectionString) return new Response(JSON.stringify({error:"tenant_database_unavailable",message:"The selected tenant database binding is not configured."}), {status:503,headers:{"content-type":"application/json"}});
    const identity: Identity = { userId: tenant.userId, organizationId: tenant.orgId, role: tenant.role };
    const confirmationSecret = (env as typeof env & { CONFIRMATION_HMAC_KEY?: string }).CONFIRMATION_HMAC_KEY;
    if (!confirmationSecret) return new Response("Server security configuration is incomplete.", { status: 503 });
    const confirmationCodec = createConfirmationCodec(confirmationSecret, organizationClaim);
    const taskResponse = await handleTaskProtocolRequest(request, tenant, identity, connection.connectionString, authInfo, confirmationCodec);
    if (taskResponse) return taskResponse;
    const handler = createMcpHandler(() => createServer(identity, tenant, connection.connectionString, confirmationCodec), { legacy: "stateless" });
    return handler.fetch(request, { authInfo });
  },
  { issuer: AUTH_ISSUER, resource, requiredScopes: ["mcp:tools"] },
);

export default {
  async scheduled(controller: ScheduledController, runtimeEnv: Env, context: ExecutionContext): Promise<void> {
    const task = (async () => {
      const tenants = await runtimeEnv.AUTH_DB.prepare(
        "SELECT DISTINCT organizationId FROM member ORDER BY organizationId",
      ).all<{organizationId:string}>();
      const bindings = runtimeEnv as typeof runtimeEnv & {
        HYPERDRIVE_SHARED?: { connectionString: string };
        HYPERDRIVE_ENTERPRISE?: { connectionString: string };
        BUSINESS_EVENTS?: { send(message: BusinessEvent): Promise<void> };
      };
      if (!bindings.BUSINESS_EVENTS) throw new Error("Business-events Queue binding is missing.");
      for (const row of tenants.results ?? []) {
        const config = await runtimeEnv.AUTH_DB.prepare(
          "SELECT databaseBinding FROM tenant_config WHERE organizationId=? LIMIT 1",
        ).bind(row.organizationId).first<{databaseBinding:string}>();
        const connection = config?.databaseBinding === "HYPERDRIVE_ENTERPRISE"
          ? bindings.HYPERDRIVE_ENTERPRISE : bindings.HYPERDRIVE_SHARED;
        if (!connection?.connectionString) continue;
        await publishTenantOutbox(connection.connectionString, row.organizationId, bindings.BUSINESS_EVENTS, 50);
      }
    })();
    context.waitUntil(task);
  },
  async queue(batch: MessageBatch<unknown>, runtimeEnv: Env): Promise<void> {
    return tracing.enterSpan("queue.consume", async span => {
    span.setAttributes({ "messaging.destination.name":batch.queue, "messaging.batch.message_count":batch.messages.length });
    if (batch.queue === "learn-mcp-step-17-business-events" || batch.queue === "learn-mcp-step-17-business-events-dlq") {
      for (const message of batch.messages) {
        try {
          const event = message.body as BusinessEvent;
          if (!event || typeof event.orgId !== "string" || typeof event.userId !== "string" ||
              typeof event.requestId !== "string" || typeof event.eventId !== "string" ||
              !EVENT_NAMES.includes(event.name) || !event.data || typeof event.data !== "object") {
            throw new Error("Invalid business-event queue message.");
          }
          const members = await runtimeEnv.AUTH_DB.prepare(
            "SELECT userId FROM member WHERE organizationId=? ORDER BY userId",
          ).bind(event.orgId).all<{userId:string}>();
          for (const member of members.results ?? []) {
            const active = await resolveTenantContext(runtimeEnv.AUTH_DB,
              { sub: member.userId, [organizationClaim]: event.orgId }, organizationClaim);
            if (!active) continue;
            const state = exports.UserState.getByName(tenantObjectName(active));
            await state.deliverEvent(event);
          }
          message.ack();
        } catch (error) {
          console.error(JSON.stringify({ event: "business_event_delivery_retry", errorName: error instanceof Error ? error.name : "UnknownError" }));
          message.retry({ delaySeconds: 30 });
        }
      }
      return;
    }
    const deadLetter = batch.queue === "learn-mcp-step-17-order-imports-dlq";
    for (const message of batch.messages) {
      try {
        const payload = message.body as ImportMessage;
        if (!payload || typeof payload.importId !== "string" || !payload.tenant ||
            typeof payload.tenant.orgId !== "string" || typeof payload.tenant.userId !== "string" ||
            typeof payload.tenant.requestId !== "string" || !Array.isArray(payload.rows) || payload.rows.length < 1) {
          throw new Error("Invalid order-import queue message.");
        }
        const orgId = payload.tenant.orgId;
        const userId = payload.tenant.userId;
        const queueTenant = await resolveTenantContext(
          runtimeEnv.AUTH_DB,
          { sub: userId, [organizationClaim]: orgId },
          organizationClaim,
        );
        const tenantConfig = queueTenant ? null : await runtimeEnv.AUTH_DB.prepare(
          "SELECT databaseBinding FROM tenant_config WHERE organizationId=? LIMIT 1",
        ).bind(orgId).first<{ databaseBinding: string }>();
        const runtimeBindings = runtimeEnv as typeof runtimeEnv & {
          HYPERDRIVE_SHARED?: { connectionString: string };
          HYPERDRIVE_ENTERPRISE?: { connectionString: string };
        };
        const bindingName = queueTenant?.hyperdriveBinding ??
          (tenantConfig?.databaseBinding === "HYPERDRIVE_ENTERPRISE" ? "HYPERDRIVE_ENTERPRISE" : "HYPERDRIVE_SHARED");
        const connection = bindingName === "HYPERDRIVE_ENTERPRISE"
          ? runtimeBindings.HYPERDRIVE_ENTERPRISE : runtimeBindings.HYPERDRIVE_SHARED;
        if (!connection?.connectionString) throw new Error("Tenant database binding is unavailable.");
        const identity: Identity = { userId, organizationId: orgId, role: queueTenant?.role ?? "revoked" };
        const imports = createImportRepository(connection.connectionString, identity);
        const belongsToUser = await imports.belongsToUser(payload.importId);
        if (!belongsToUser) {
          console.error(JSON.stringify({ event: "order_import_rejected", reason: "import_owner_mismatch" }));
        } else if (deadLetter) {
          await imports.failRows(payload.importId, payload.rows, "This batch exceeded the queue retry limit and was moved to the dead-letter queue.");
        } else if (!queueTenant) {
          await imports.failRows(payload.importId, payload.rows, "Import refused because the initiating user is no longer a member of this company.", "refused");
        } else if (!["admin", "administrator", "owner"].includes(queueTenant.role)) {
          await imports.failRows(payload.importId, payload.rows, "Import refused because the initiating user's current role no longer permits order imports.", "refused");
        } else {
          await imports.process(payload.rows, payload.importId);
        }
        message.ack();
      } catch (error) {
        console.error(JSON.stringify({
          event: "order_import_batch_retry",
          queue: deadLetter ? "dead-letter" : "primary",
          errorName: error instanceof Error ? error.name : "UnknownError",
        }));
        message.retry({ delaySeconds: 10 });
      }
    }
    });
  },
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    const origin = request.headers.get("origin");
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Forbidden origin", { status: 403, headers: { "cache-control": "no-store", "vary": "Origin" } });
    if (url.pathname === "/sign-in") return renderSignIn(request);
    if (url.pathname === "/sign-up") return renderSignUp(request);
    if (url.pathname === "/consent") return renderConsent(request);
    if (url.pathname === "/select-organization") return renderOrganizationPicker(request);
    if (url.pathname === "/sign-out") return renderSignOut();
    if (url.pathname === "/api/auth" || url.pathname.startsWith("/api/auth/")) return auth.handler(request);
    if (url.pathname === "/.well-known/jwks.json") { try { return Response.json(await readPublicJwks(env.AUTH_DB), { headers: { "cache-control": "public, max-age=300" } }); } catch { return Response.json({ error: "jwks_unavailable" }, { status: 503, headers: { "cache-control": "no-store" } }); } }
    if (url.pathname === "/__internal/migrate") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const migrationEnv = env as typeof env & { MIGRATION_SECRET?: string }; const expected = migrationEnv.MIGRATION_SECRET;
      const authorization = request.headers.get("authorization") ?? ""; const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!expected || !supplied || !(await constantTimeEqual(supplied, expected))) return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
      return Response.json(await applyAuthMigrations(), { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/__internal/cimd-diagnostic") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const migrationEnv = env as typeof env & { MIGRATION_SECRET?: string };
      const expected = migrationEnv.MIGRATION_SECRET;
      const authorization = request.headers.get("authorization") ?? "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!expected || !supplied || !(await constantTimeEqual(supplied, expected))) {
        return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store", "www-authenticate": "Bearer" } });
      }
      const targets = [
        { client: "Claude", url: "https://claude.ai/oauth/mcp-oauth-client-metadata" },
        { client: "ChatGPT", url: "https://chatgpt.com/oauth/client.json" },
      ];
      const results = await Promise.all(targets.map(async ({ client, url }) => {
        const started = Date.now();
        let pinned: Record<string, unknown>;
        const pinnedStarted = Date.now();
        try {
          const response = await fetchClientMetadataResource(new Request(url, {
            method: "GET", headers: { accept: "application/json" },
            redirect: "manual", signal: AbortSignal.timeout(12000),
          }));
          const body = await response.text();
          let jsonValid = false;
          let metadataFields: string[] = [];
          try { const parsed = JSON.parse(body); jsonValid = !!parsed && typeof parsed === "object" && !Array.isArray(parsed); metadataFields = jsonValid ? Object.keys(parsed).slice(0, 30) : []; } catch {}
          pinned = { elapsedMs: Date.now() - pinnedStarted, status: response.status, contentType: response.headers.get("content-type"), server: response.headers.get("server"), cfMitigated: response.headers.get("cf-mitigated"), locationHost: response.headers.get("location") ? (() => { try { return new URL(response.headers.get("location")!, url).host; } catch { return "invalid"; } })() : null, bodyPreview: body.slice(0, 500), jsonValid, metadataFields };
        } catch (error) { pinned = { elapsedMs: Date.now() - pinnedStarted, error: error instanceof Error ? error.message : String(error) }; }

        let nativeFetch: Record<string, unknown>;
        const nativeStarted = Date.now();
        try {
          const response = await fetch(url, {
            method: "GET", headers: { accept: "application/json", "user-agent": "Learn-MCP-CIMD-Diagnostic/1.0" },
            redirect: "manual", signal: AbortSignal.timeout(12000),
          });
          const body = await response.text();
          let jsonValid = false;
          let metadataFields: string[] = [];
          try { const parsed = JSON.parse(body); jsonValid = !!parsed && typeof parsed === "object" && !Array.isArray(parsed); metadataFields = jsonValid ? Object.keys(parsed).slice(0, 30) : []; } catch {}
          nativeFetch = { elapsedMs: Date.now() - nativeStarted, status: response.status, contentType: response.headers.get("content-type"), server: response.headers.get("server"), cfMitigated: response.headers.get("cf-mitigated"), locationHost: response.headers.get("location") ? (() => { try { return new URL(response.headers.get("location")!, url).host; } catch { return "invalid"; } })() : null, bodyPreview: body.slice(0, 500), jsonValid, metadataFields };
        } catch (error) { nativeFetch = { elapsedMs: Date.now() - nativeStarted, error: error instanceof Error ? error.message : String(error) }; }
        return { client, host: new URL(url).host, pinnedTransport: pinned, nativeFetch, elapsedMs: Date.now() - started };
      }));
      return Response.json({ ok: true, testedAt: new Date().toISOString(), results }, {
        headers: { "cache-control": "no-store" },
      });
    }
    if (url.pathname === "/__internal/db-health") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const migrationEnv = env as typeof env & { MIGRATION_SECRET?: string };
      const expected = migrationEnv.MIGRATION_SECRET;
      const authorization = request.headers.get("authorization") ?? "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!expected || !supplied || !(await constantTimeEqual(supplied, expected))) {
        return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store", "www-authenticate": "Bearer" } });
      }
      const bindings = env as typeof env & {
        HYPERDRIVE_SHARED?: { connectionString: string };
        HYPERDRIVE_ENTERPRISE?: { connectionString: string };
      };
      if (!bindings.HYPERDRIVE_SHARED?.connectionString || !bindings.HYPERDRIVE_ENTERPRISE?.connectionString) {
        return Response.json({ ok: false, error: "A Hyperdrive binding is missing." }, { status: 503, headers: { "cache-control": "no-store" } });
      }
      const [shared, enterprise] = await Promise.all([
        verifyDatabaseConnection(bindings.HYPERDRIVE_SHARED.connectionString),
        verifyDatabaseConnection(bindings.HYPERDRIVE_ENTERPRISE.connectionString),
      ]);
      return Response.json({ ok: true, databases: { shared, enterprise } }, { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/.well-known/oauth-protected-resource" ||
        url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      return Response.json({
        resource,
        authorization_servers: [AUTH_ISSUER],
        scopes_supported: ["mcp:tools","stockroom:read","stockroom:write","stockroom:admin","stockroom:destructive"],
        bearer_methods_supported: ["header"],
      }, { headers: { "cache-control": "public, max-age=300" } });
    }
    if (url.pathname === "/mcp") return protectedMcp(request);
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
