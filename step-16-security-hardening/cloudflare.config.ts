import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-16",
    entrypoint,
    compatibilityDate: "2026-12-11",
    // Step 15 fetches the separate JWKS Worker on this same account via workers.dev.
    // Cloudflare requires this flag for same-account Worker-to-Worker global fetches.
    compatibilityFlags: ["global_fetch_strictly_public"],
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
      AUTH_DB: bindings.d1({ name: "learn-mcp-step-14-auth", id: "4fa5f351-35de-49f4-b40d-9c7872e637d0" }),
      COMPANY_SETTINGS: bindings.kv({ id: "8195408502494e54953a234f3b80637a" }),
      // Step 16 uses fresh Neon branches forked from the verified Step 15 shared and enterprise datasets.
      HYPERDRIVE_SHARED: bindings.hyperdrive({ id: "00000000000000000000000000000000", dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" } }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({ id: "11111111111111111111111111111111", dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" } }),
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
      GenerateSalesReportWorkflow: exports.workflow({ name: "generate-sales-report-step-16" }),
    },
  },
});
