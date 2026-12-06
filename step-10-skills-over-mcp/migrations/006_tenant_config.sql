CREATE TABLE IF NOT EXISTS tenant_config (
 organizationId TEXT PRIMARY KEY,
 tier TEXT NOT NULL DEFAULT 'shared' CHECK (tier IN ('shared','enterprise')),
 updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tenant_config_tier_idx ON tenant_config(tier);
