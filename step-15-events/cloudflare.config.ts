import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-15",
    entrypoint,
    compatibilityDate: "2026-12-11",
    workersDev: true,
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true, destinations: ["cloudflare"] },
      traces: { enabled: true, headSamplingRate: 1, persist: true, destinations: ["cloudflare"] },
    },
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-15.yolkova.workers.dev"),
      AUTH_DB: bindings.d1({ name: "learn-mcp-step-14-auth", id: "2f382fec-c37f-4253-af5b-e8a688331fba" }),
      COMPANY_SETTINGS: bindings.kv({ id: "a889c95a74464e7f8fe61184e6291477" }),
      // Step 15 Neon branches are copy-on-write children of the verified Step 14 tenant datasets.
      HYPERDRIVE_SHARED: bindings.hyperdrive({ id: "d5c7a2832fbb465dbe63947bda1ffda9", dev: { connectionString: "postgresql://mcp_connector:replace-me@localhost:5432/neondb" } }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({ id: "5a9ec2212e7147359f4064dc29b4c2c7", dev: { connectionString: "postgresql://mcp_connector:replace-me@localhost:5432/neondb" } }),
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
