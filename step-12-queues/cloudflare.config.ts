import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-12",
    entrypoint,
    compatibilityDate: "2026-12-04",
    workersDev: true,
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-12.ipatel-me.workers.dev"),
      // Each bootcamp step must own its OAuth client, consent, token and session state.
      // Step 12 has a dedicated D1 database; do not reuse Step 11's AUTH_DB.
      AUTH_DB: bindings.d1({
        name: "learn-mcp-step-12-auth",
        id: "53b3c253-3fd9-4730-9cbc-ea62df3eba5d",
      }),
      COMPANY_SETTINGS: bindings.kv({
        id: "3966ac27ca2b40078bc6290a84a621ec",
      }),
      HYPERDRIVE_SHARED: bindings.hyperdrive({
        id: "9c195db1eb1b4c97a27d16cc48c07603",
        dev: {
          connectionString: "postgresql://mcp_step10_shared:replace-me@localhost:5432/neondb",
        },
      }),
      HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({
        id: "c2c0d9870bbc42ab97cb8b98afd0ef19",
        dev: {
          connectionString: "postgresql://mcp_step10_enterprise:replace-me@localhost:5432/step09_enterprise",
        },
      }),
      AI: bindings.ai(),
      ORDER_IMPORTS: bindings.queue({ name: "learn-mcp-step-12-order-imports" }),
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
    },
    triggers: [
      triggers.queue({ name: "learn-mcp-step-12-order-imports", deadLetterQueue: "learn-mcp-step-12-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
      triggers.queue({ name: "learn-mcp-step-12-order-imports-dlq", maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
    ],
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
