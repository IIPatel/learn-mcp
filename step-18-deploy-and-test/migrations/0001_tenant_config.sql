CREATE TABLE IF NOT EXISTS tenant_config (
  organizationId TEXT PRIMARY KEY,
  tier TEXT NOT NULL DEFAULT 'shared' CHECK (tier IN ('shared','enterprise')),
  databaseBinding TEXT NOT NULL DEFAULT 'HYPERDRIVE_SHARED' CHECK (databaseBinding IN ('HYPERDRIVE_SHARED','HYPERDRIVE_ENTERPRISE')),
  seedStatus TEXT NOT NULL DEFAULT 'pending' CHECK (seedStatus IN ('pending','complete')),
  updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tenant_config_tier_idx ON tenant_config(tier);
