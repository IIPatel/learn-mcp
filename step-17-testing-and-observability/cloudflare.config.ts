import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-17",
    entrypoint,
    compatibilityDate: "2026-12-16",
    // Step 17 owns its OAuth issuer and public JWKS endpoint; it has no Step 14/15 Worker dependency.
    workersDev: true,
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true, destinations: ["cloudflare"] },
      traces: { enabled: true, headSamplingRate: 1, persist: true, destinations: ["cloudflare"] },
    },
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-17.yolkova.workers.dev"),
      AUTH_DB: bindings.d1({ name: "learn-mcp-step-17-auth", id: "44a2f709-7a72-40af-8af0-bf5e867904c8" }),
      COMPANY_SETTINGS: bindings.kv({ id: "fa9ab070e5eb4d1085a52baff0d6d3cf" }),
      // Dedicated least-privilege PostgreSQL roles; Hyperdrive caching is disabled for tenant-sensitive queries.
      HYPERDRIVE_SHARED: bindings.hyperdrive({ id: "REPLACE_STEP17_SHARED_HYPERDRIVE_ID", dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" } }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({ id: "REPLACE_STEP17_ENTERPRISE_HYPERDRIVE_ID", dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" } }),
      AI: bindings.ai(),
      GenerateSalesReportWorkflow: bindings.workflow({ name: "generate-sales-report-step-17", worker: "learn-mcp-step-17", exportName: "GenerateSalesReportWorkflow" }),
      ORDER_IMPORTS: bindings.queue({ name: "learn-mcp-step-17-order-imports" }),
      BUSINESS_EVENTS: bindings.queue({ name: "learn-mcp-step-17-business-events" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
      CONFIRMATION_HMAC_KEY: bindings.secret(),
    },
    triggers: [
      triggers.queue({ name: "learn-mcp-step-17-order-imports", deadLetterQueue: "learn-mcp-step-17-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
      triggers.queue({ name: "learn-mcp-step-17-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
      triggers.queue({ name: "learn-mcp-step-17-business-events", deadLetterQueue: "learn-mcp-step-17-business-events-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 10, retryDelay: 30 }),
      triggers.queue({ name: "learn-mcp-step-17-business-events-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 20, retryDelay: 60 }),
      triggers.scheduled({ schedule: "*/1 * * * *" }),
    ],
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
      TenantAudit: exports.durableObject({ storage: "sqlite" }),
      GenerateSalesReportWorkflow: exports.workflow({ name: "generate-sales-report-step-17" }),
    },
  },
});
