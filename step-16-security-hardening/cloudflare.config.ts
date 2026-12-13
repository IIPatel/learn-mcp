import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-16",
    entrypoint,
    compatibilityDate: "2026-12-11",
    // Step 16 owns its OAuth issuer and public JWKS endpoint; it has no Step 14/15 Worker dependency.
    workersDev: true,
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true, destinations: ["cloudflare"] },
      traces: { enabled: true, headSamplingRate: 1, persist: true, destinations: ["cloudflare"] },
    },
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-16.yolkova.workers.dev"),
      AUTH_DB: bindings.d1({ name: "learn-mcp-step-16-auth", id: "4fa5f351-35de-49f4-b40d-9c7872e637d0" }),
      COMPANY_SETTINGS: bindings.kv({ id: "8195408502494e54953a234f3b80637a" }),
      // Dedicated least-privilege PostgreSQL roles; Hyperdrive caching is disabled for tenant-sensitive queries.
      HYPERDRIVE_SHARED: bindings.hyperdrive({ id: "73b15ef1fe1640c38163457c26a4fb25", dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" } }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({ id: "c7505cfdd1a5408a8375bc8374eda67e", dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" } }),
      AI: bindings.ai(),
      GenerateSalesReportWorkflow: bindings.workflow({ name: "generate-sales-report-step-16", worker: "learn-mcp-step-16", exportName: "GenerateSalesReportWorkflow" }),
      ORDER_IMPORTS: bindings.queue({ name: "learn-mcp-step-16-order-imports" }),
      BUSINESS_EVENTS: bindings.queue({ name: "learn-mcp-step-16-business-events" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
      CONFIRMATION_HMAC_KEY: bindings.secret(),
    },
    triggers: [
      triggers.queue({ name: "learn-mcp-step-16-order-imports", deadLetterQueue: "learn-mcp-step-16-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
      triggers.queue({ name: "learn-mcp-step-16-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
      triggers.queue({ name: "learn-mcp-step-16-business-events", deadLetterQueue: "learn-mcp-step-16-business-events-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 10, retryDelay: 30 }),
      triggers.queue({ name: "learn-mcp-step-16-business-events-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 20, retryDelay: 60 }),
      triggers.scheduled({ schedule: "*/1 * * * *" }),
    ],
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
      TenantAudit: exports.durableObject({ storage: "sqlite" }),
      GenerateSalesReportWorkflow: exports.workflow({ name: "generate-sales-report-step-16" }),
    },
  },
});
