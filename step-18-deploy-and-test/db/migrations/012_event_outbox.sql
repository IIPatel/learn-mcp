-- Step 15: tenant-scoped transactional outbox. Additive and safe to reapply.
CREATE TABLE IF NOT EXISTS public.event_outbox (
  org_id text NOT NULL,
  actor_user_id text NOT NULL,
  request_id text NOT NULL,
  event_id text NOT NULL,
  event_name text NOT NULL CHECK (event_name IN ('order.created','sales.threshold_reached')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id,event_id)
);
CREATE INDEX IF NOT EXISTS event_outbox_pending_idx ON public.event_outbox (created_at) WHERE published_at IS NULL;
CREATE INDEX IF NOT EXISTS event_outbox_recent_idx ON public.event_outbox (org_id,occurred_at DESC);
ALTER TABLE public.event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_outbox FORCE ROW LEVEL SECURITY;
DO $policy$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='event_outbox' AND policyname='tenant_isolation') THEN
    EXECUTE 'CREATE POLICY tenant_isolation ON public.event_outbox USING (org_id = current_setting(''app.tenant_id'', true)) WITH CHECK (org_id = current_setting(''app.tenant_id'', true))';
  END IF;
END $policy$;
DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_connector') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON public.event_outbox TO mcp_connector';
    EXECUTE 'REVOKE TRUNCATE ON public.event_outbox FROM mcp_connector';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_step14') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON public.event_outbox TO mcp_step14';
    EXECUTE 'REVOKE TRUNCATE ON public.event_outbox FROM mcp_step14';
  END IF;
END $grant$;
