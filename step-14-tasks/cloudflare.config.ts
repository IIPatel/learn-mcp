import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-14",
    entrypoint,
    compatibilityDate: "2026-12-11",
    workersDev: true,
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-14.yolkova.workers.dev"),
      AUTH_DB: bindings.d1({ name: "learn-mcp-step-14-auth", id: "2f382fec-c37f-4253-af5b-e8a688331fba" }),
      COMPANY_SETTINGS: bindings.kv({ id: "a889c95a74464e7f8fe61184e6291477" }),
      // Replace these two IDs with the dedicated Step 14 Hyperdrive configs before deployment.
      HYPERDRIVE_SHARED: bindings.hyperdrive({ id: "00000000000000000000000000000014", dev: { connectionString: "postgresql://mcp_connector:replace-me@localhost:5432/neondb" } }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({ id: "00000000000000000000000000000015", dev: { connectionString: "postgresql://mcp_connector:replace-me@localhost:5432/neondb" } }),
      AI: bindings.ai(),
      GenerateSalesReportWorkflow: bindings.workflow({ name: "generate-sales-report-step-14", worker: "learn-mcp-step-14", exportName: "GenerateSalesReportWorkflow" }),
      ORDER_IMPORTS: bindings.queue({ name: "learn-mcp-step-14-order-imports" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
    },
    triggers: [
      triggers.queue({ name: "learn-mcp-step-14-order-imports", deadLetterQueue: "learn-mcp-step-14-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
      triggers.queue({ name: "learn-mcp-step-14-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
    ],
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
      GenerateSalesReportWorkflow: exports.workflow({ name: "generate-sales-report-step-14" }),
    },
  },
});
