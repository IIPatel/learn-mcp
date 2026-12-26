import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Remote Hyperdrive connections exist only for staging and production.
// Local development uses local Postgres bindings and does not consume account quota.
const HYPERDRIVE_IDS = {
  staging: {
    shared: "REPLACE_WITH_STEP18_STAGING_SHARED_HYPERDRIVE_ID",
    enterprise: "REPLACE_WITH_STEP18_STAGING_ENTERPRISE_HYPERDRIVE_ID",
  },
  production: {
    shared: "REPLACE_WITH_STEP18_PRODUCTION_SHARED_HYPERDRIVE_ID",
    enterprise: "REPLACE_WITH_STEP18_PRODUCTION_ENTERPRISE_HYPERDRIVE_ID",
  },
} as const;

const environments = {
  dev: {
    workerName: "learn-mcp-step-18-dev",
    origin: "https://learn-mcp-step-18-dev.yolkova.workers.dev",
    d1: { name: "learn-mcp-step-18-auth-dev", id: "9e935b59-e883-4565-afba-bbcd11b44b3a" },
    kv: "7841a9bca687457b9bd14faf0af246d8",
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
    origin: "https://learn-mcp-step-18-staging.yolkova.workers.dev",
    d1: { name: "learn-mcp-step-18-auth-staging", id: "9f1ce244-3d01-4fad-9d89-f0b9b9aac354" },
    kv: "7d5ac88a5ea541dcbea4dedf1be7a913",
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
    d1: { name: "learn-mcp-step-18-auth", id: "021bcbfc-cc42-4bbb-8ba8-3681181b07eb" },
    kv: "f73218680bf040d3aca109cc301bb6ce",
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
        HYPERDRIVE_SHARED: bindings.hyperdrive({
          dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" },
        }),
        HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({
          dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" },
        }),
      }
    : {
        HYPERDRIVE_SHARED: bindings.hyperdrive({
          id: hyperdrive.shared,
          dev: { connectionString: "postgresql://mcp_connector:local-dev-only@localhost:5432/neondb" },
        }),
        HYPERDRIVE_ENTERPRISE: bindings.hyperdrive({
          id: hyperdrive.enterprise,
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
