import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-15",
    entrypoint,
    compatibilityDate: "2026-12-11",
    workersDev: true,
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-15.yolkova.workers.dev"),
      AUTH_DB: bindings.d1({ name: "learn-mcp-step-15-auth", id: "00000000-0000-0000-0000-000000000015" }),
      COMPANY_SETTINGS: bindings.kv({ id: "00000000000000000000000000000015" }),
      // Dedicated Step 14 Neon branches; isolated from all earlier steps.
      HYPERDRIVE_SHARED: bindings.hyperdrive({ id: "00000000000000000000000000000015", dev: { connectionString: "postgresql://mcp_connector:replace-me@localhost:5432/neondb" } }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({ id: "00000000000000000000000000000016", dev: { connectionString: "postgresql://mcp_connector:replace-me@localhost:5432/neondb" } }),
      AI: bindings.ai(),
      GenerateSalesReportWorkflow: bindings.workflow({ name: "generate-sales-report-step-15", worker: "learn-mcp-step-15", exportName: "GenerateSalesReportWorkflow" }),
      ORDER_IMPORTS: bindings.queue({ name: "learn-mcp-step-15-order-imports" }),
      BUSINESS_EVENTS: bindings.queue({ name: "learn-mcp-step-15-business-events" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
    },
    triggers: [
      triggers.queue({ name: "learn-mcp-step-15-order-imports", deadLetterQueue: "learn-mcp-step-15-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
      triggers.queue({ name: "learn-mcp-step-15-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
      triggers.queue({ name: "learn-mcp-step-15-business-events", deadLetterQueue: "learn-mcp-step-15-business-events-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 10, retryDelay: 30 }),
      triggers.queue({ name: "learn-mcp-step-15-business-events-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 20, retryDelay: 60 }),
      triggers.scheduled({ schedule: "*/1 * * * *" }),
    ],
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
      GenerateSalesReportWorkflow: exports.workflow({ name: "generate-sales-report-step-15" }),
    },
  },
});
