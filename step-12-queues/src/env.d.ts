import type { ImportMessage } from "./imports";

export {};

declare global {
  interface Env {
    BETTER_AUTH_URL: string;
    BETTER_AUTH_SECRET: string;
    MIGRATION_SECRET: string;
    AUTH_DB: D1Database;
    COMPANY_SETTINGS: KVNamespace;
    HYPERDRIVE_SHARED: { connectionString: string };
    HYPERDRIVE_ENTERPRISE: { connectionString: string };
    ORDER_IMPORTS: Queue<ImportMessage>;
  }
}
