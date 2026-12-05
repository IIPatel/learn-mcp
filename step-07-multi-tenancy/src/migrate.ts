import { getMigrations } from "better-auth/db/migration";
import { env } from "cloudflare:workers";
import { auth } from "./auth";

export async function applyAuthMigrations(): Promise<{ created: number; added: number }> {
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  await env.AUTH_DB.exec(`CREATE TABLE IF NOT EXISTS tenant_config (
    organizationId TEXT PRIMARY KEY,
    tier TEXT NOT NULL DEFAULT 'shared' CHECK (tier IN ('shared','enterprise')),
    updatedAt INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS tenant_config_tier_idx ON tenant_config(tier);`);
  return { created: toBeCreated.length, added: toBeAdded.length };
}
