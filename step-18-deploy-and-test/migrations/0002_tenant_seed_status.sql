-- Track tenant demo-data provisioning so failed attempts can retry on sign-in.
ALTER TABLE tenant_config
  ADD COLUMN seedStatus TEXT NOT NULL DEFAULT 'pending'
  CHECK (seedStatus IN ('pending', 'complete'));
