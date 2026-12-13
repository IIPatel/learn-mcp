-- Step 12 hardening: request-level idempotency for background imports.
-- Existing imports remain valid; only new requests that supply a key participate.
ALTER TABLE public.imports ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE public.imports ADD COLUMN IF NOT EXISTS request_hash text;
ALTER TABLE public.imports
  ADD CONSTRAINT imports_idempotency_key_length
  CHECK (idempotency_key IS NULL OR length(idempotency_key) BETWEEN 8 AND 128);
ALTER TABLE public.imports
  ADD CONSTRAINT imports_request_hash_format
  CHECK (request_hash IS NULL OR request_hash ~ '^[a-f0-9]{64}$');
CREATE UNIQUE INDEX IF NOT EXISTS imports_org_user_idempotency_key_idx
  ON public.imports(org_id, user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
