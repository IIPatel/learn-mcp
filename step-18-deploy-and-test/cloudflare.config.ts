import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Remote Hyperdrive connections exist only for staging and production.
// Local development uses local Postgres bindings and does not consume account quota.
const HYPERDRIVE_IDS = {
  staging: {
    shared: "d0fc1444044a410e8b29f51c34fc329d",
    enterprise: "ed9f4c92d1aa42a49d5d273775ad2217",
  },
  production: {
    shared: "cbec728524bb49379e2b8256d8a78905",
    enterprise: "acd2fc6b0c434da3bb6934a90e045baa",
  },
} as const;

const environments = {
  dev: {
    workerName: "learn-mcp-step-18-dev",
    origin: "https://learn-mcp-step-18-dev.yolkova.workers.dev",
    d1: { name: "learn-mcp-step-18-auth-dev", id: "52d90ecc-9c37-4267-84dd-e40f617d4d32" },
    kv: "24d64a58fa654f0a9a772b56d305ceef",
    queues: {
      imports: "learn-mcp-step-18-order-imports-dev",
      importsDlq: "learn-mcp-step-18-order-imports-dlq-dev",
      events: "learn-mcp-step-18-business-events-dev",
      eventsDlq: "learn-mcp-step-18-business-events-dlq-dev",
    },
    workflow: "generate-sales-report-step-18-dev",
  },
  staging: {
    workerName: "learn-mcp-step-18-staging",
    origin: "https://learn-mcp-step-18-staging.ibrahimpatel009.workers.dev",
    d1: { name: "learn-mcp-step-18-auth-staging", id: "df365d98-8104-4c42-9cf1-0cfbe08b6965" },
    kv: "298c4005c7b745fc8d2fe29cc877ef5d",
    queues: {
      imports: "learn-mcp-step-18-order-imports-staging",
      importsDlq: "learn-mcp-step-18-order-imports-dlq-staging",
      events: "learn-mcp-step-18-business-events-staging",
      eventsDlq: "learn-mcp-step-18-business-events-dlq-staging",
    },
    workflow: "generate-sales-report-step-18-staging",
  },
  production: {
    workerName: "learn-mcp-step-18",
    origin: "https://learn-mcp-step-18.yolkova.workers.dev",
    d1: { name: "learn-mcp-step-18-auth", id: "6dee3721-3441-4395-8c91-dd2a76573adc" },
    kv: "f1706d524ce04f5d8f25255c50e350c0",
    queues: {
      imports: "learn-mcp-step-18-order-imports",
      importsDlq: "learn-mcp-step-18-order-imports-dlq",
      events: "learn-mcp-step-18-business-events",
      eventsDlq: "learn-mcp-step-18-business-events-dlq",
    },
    workflow: "generate-sales-report-step-18",
  },
} as const;

export default defineConfig(({ mode }) => {
  const environment = mode === "production" ? "production" : mode === "staging" ? "staging" : "dev";
  const selected = environments[environment];
  const hyperdrive = environment === "dev" ? null : HYPERDRIVE_IDS[environment];

  const databaseBindings = environment === "dev"
    ? {
        // Both tiers remain separately routed in application code; local development
        // uses the same local Postgres service unless a dedicated local enterprise DB is supplied.
        HYPERDRIVE_SHARED: bindings.json({ connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" }),
        HYPERDRIVE_ENTERPRISE: bindings.json({ connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" }),
      }
    : {
        HYPERDRIVE_SHARED: bindings.hyperdrive({
          id: hyperdrive!.shared,
          dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" },
        }),
        HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({
          id: hyperdrive!.enterprise,
          dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" },
        }),
      };

  return {
    worker: {
      name: selected.workerName,
      entrypoint,
      compatibilityDate: "2026-12-26",
      workersDev: true,
      observability: {
        enabled: true,
        headSamplingRate: 1,
        redactQueryString: true,
        logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true, destinations: ["cloudflare"] },
        traces: { enabled: true, headSamplingRate: 1, persist: true, destinations: ["cloudflare"] },
      },
      env: {
        APP_NAME: bindings.text("learn-mcp-step-18"),
        BETTER_AUTH_URL: bindings.text(selected.origin),
        ORDER_IMPORTS_QUEUE_NAME: bindings.text(selected.queues.imports),
        ORDER_IMPORTS_DLQ_NAME: bindings.text(selected.queues.importsDlq),
        BUSINESS_EVENTS_QUEUE_NAME: bindings.text(selected.queues.events),
        BUSINESS_EVENTS_DLQ_NAME: bindings.text(selected.queues.eventsDlq),
        AUTH_DB: bindings.d1({ name: selected.d1.name, id: selected.d1.id }),
        COMPANY_SETTINGS: bindings.kv({ id: selected.kv }),
        // Tenant tier routing remains intact; only local development shares a local Postgres endpoint.
        ...databaseBindings,
        AI: bindings.ai(),
        GenerateSalesReportWorkflow: bindings.workflow({
          name: selected.workflow,
          worker: selected.workerName,
          exportName: "GenerateSalesReportWorkflow",
        }),
        ORDER_IMPORTS: bindings.queue({ name: selected.queues.imports }),
        BUSINESS_EVENTS: bindings.queue({ name: selected.queues.events }),
        BETTER_AUTH_SECRET: bindings.secret(),
        MIGRATION_SECRET: bindings.secret(),
        CONFIRMATION_HMAC_KEY: bindings.secret(),
      },
      triggers: [
        triggers.queue({ name: selected.queues.imports, deadLetterQueue: selected.queues.importsDlq, maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3, retryDelay: 10 }),
        triggers.queue({ name: selected.queues.importsDlq, maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 3 }),
        triggers.queue({ name: selected.queues.events, deadLetterQueue: selected.queues.eventsDlq, maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 10, retryDelay: 30 }),
        triggers.queue({ name: selected.queues.eventsDlq, maxBatchSize: 10, maxBatchTimeout: 5, maxRetries: 20, retryDelay: 60 }),
        triggers.scheduled({ schedule: "*/1 * * * *" }),
      ],
      exports: {
        UserState: exports.durableObject({ storage: "sqlite" }),
        TenantAudit: exports.durableObject({ storage: "sqlite" }),
        GenerateSalesReportWorkflow: exports.workflow({ name: selected.workflow }),
      },
    },
  };
});
