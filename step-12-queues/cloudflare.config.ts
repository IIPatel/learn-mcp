import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-11",
    entrypoint,
    compatibilityDate: "2026-12-04",
    workersDev: true,
    env: {
      BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-11.ipatel-me.workers.dev"),
      AUTH_DB: bindings.d1({
        name: "learn-mcp-step-11-auth",
        id: "39b1d827-05cb-469a-a5f1-2297b8189636",
      }),
      COMPANY_SETTINGS: bindings.kv({
        id: "69d4fc2b092c4bb9b8a652ad54d1233b",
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
      BETTER_AUTH_SECRET: bindings.secret(),
      MIGRATION_SECRET: bindings.secret(),
    },
    exports: {
      UserState: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
