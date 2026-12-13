import { getMigrations } from "better-auth/db/migration";
import { env } from "cloudflare:workers";
import { auth } from "./auth";

export async function applyAuthMigrations(): Promise<{ created: number; added: number }> {
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  await env.AUTH_DB.prepare(
    "CREATE TABLE IF NOT EXISTS tenant_config (organizationId TEXT PRIMARY KEY, tier TEXT NOT NULL DEFAULT 'shared' CHECK (tier IN ('shared','enterprise')), databaseBinding TEXT NOT NULL DEFAULT 'HYPERDRIVE_SHARED' CHECK (databaseBinding IN ('HYPERDRIVE_SHARED','HYPERDRIVE_ENTERPRISE')), updatedAt INTEGER NOT NULL)",
  ).run();
  await env.AUTH_DB.prepare(
    "CREATE INDEX IF NOT EXISTS tenant_config_tier_idx ON tenant_config(tier)",
  ).run();
  return { created: toBeCreated.length, added: toBeAdded.length };
}
