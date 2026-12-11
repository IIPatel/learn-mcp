import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-13",
    entrypoint,
    compatibilityDate: "2026-12-04",
    workersDev: true,
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-13.ipatel-me.workers.dev"),
      // Each bootcamp step must own its OAuth client, consent, token and session state.
      // Step 12 has a dedicated D1 database; do not reuse Step 11's AUTH_DB.
      AUTH_DB: bindings.d1({
        name: "learn-mcp-step-13-auth",
        id: "1618767e-4a30-48dd-a2a7-ca46f9304f5b",
      }),
      COMPANY_SETTINGS: bindings.kv({
        id: "6bd1a941dc974c4f8fef52d0734a5d7f",
      }),
      HYPERDRIVE_SHARED: bindings.hyperdrive({
        id: "654a542abc9a4463b05a8a133a3e27df",
        dev: {
          connectionString: "postgresql://mcp_step10_shared:replace-me@localhost:5432/neondb",
        },
      }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({
        id: "58e0a47e20e54cbbac952a46dbd6b8a8",
        dev: {
          connectionString: "postgresql://mcp_step10_enterprise:replace-me@localhost:5432/step09_enterprise",
        },
      }),
      AI: bindings.ai(),
      ORDER_IMPORTS: bindings.queue({ name: "learn-mcp-step-13-order-imports" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
    },
    triggers: [
      triggers.queue({ name: "learn-mcp-step-13-order-imports", deadLetterQueue: "learn-mcp-step-13-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
      triggers.queue({ name: "learn-mcp-step-13-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
    ],
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
      GenerateSalesReportWorkflow: exports.workflow({ name: "generate-sales-report", defaultRetention: { success: "3 days", error: "7 days" } }),
    },
  },
});
