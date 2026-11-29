# Step 04 D1 migrations

Better Auth's own CLI cannot obtain Cloudflare Worker bindings when this configuration is loaded outside the Workers runtime. This step therefore uses Better Auth's documented programmatic migration API, which is specifically intended for Workers and other environments where the CLI is unavailable.

- Source of truth: the configured Better Auth instance in `src/auth.ts`.
- Migration runner: `src/migrate.ts`, using `getMigrations(auth.options)` and `runMigrations()`.
- Automated test setup applies the same migration plan to the isolated local D1 database before tests.
- The deployed Worker exposes a temporary, secret-gated `POST /__internal/migrate` endpoint to apply the same migration plan to the dedicated remote D1 database. Remove this endpoint after the first successful migration, and delete the one-time `MIGRATION_SECRET` binding.

No manually duplicated schema is maintained; adding or changing Better Auth plugins changes the migration plan generated from `auth.options`.
