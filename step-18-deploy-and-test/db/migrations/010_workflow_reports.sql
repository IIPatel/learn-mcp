-- Step 13: durable, tenant-scoped sales report jobs.
CREATE TABLE IF NOT EXISTS public.report_jobs (
  org_id text NOT NULL,
  report_id text NOT NULL,
  user_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','running','awaiting_approval','published','refused','expired','failed')),
  current_step text NOT NULL DEFAULT 'queued',
  report jsonb,
  approved_by text,
  published_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, report_id)
);
CREATE INDEX IF NOT EXISTS report_jobs_user_created_idx ON public.report_jobs(org_id,user_id,created_at DESC);
ALTER TABLE public.report_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_jobs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.report_jobs;
CREATE POLICY tenant_isolation ON public.report_jobs
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_connector') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO mcp_connector';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.report_jobs TO mcp_connector';
    EXECUTE 'REVOKE TRUNCATE ON public.report_jobs FROM mcp_connector';
  END IF;
END $$;
