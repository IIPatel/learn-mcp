import { getMigrations } from "better-auth/db/migration";
import { auth } from "./auth";

/**
 * Apply the schema required by the exact Better Auth plugins configured in
 * auth.ts. This is the supported migration path for D1 from a Worker runtime.
 */
export async function applyAuthMigrations(): Promise<{ created: number; added: number }> {
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  return { created: toBeCreated.length, added: toBeAdded.length };
}
