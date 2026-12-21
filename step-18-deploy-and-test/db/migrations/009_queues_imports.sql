-- Step 12: durable, tenant-scoped order import tracking.
CREATE TABLE IF NOT EXISTS public.imports (
  org_id text NOT NULL,
  import_id text NOT NULL,
  user_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','processing','completed','completed_with_errors','refused','failed')),
  total_rows integer NOT NULL CHECK (total_rows BETWEEN 1 AND 500),
  processed_rows integer NOT NULL DEFAULT 0 CHECK (processed_rows >= 0),
  failed_rows integer NOT NULL DEFAULT 0 CHECK (failed_rows >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, import_id)
);
CREATE TABLE IF NOT EXISTS public.import_rows (
  org_id text NOT NULL,
  import_id text NOT NULL,
  row_number integer NOT NULL CHECK (row_number >= 2),
  status text NOT NULL CHECK (status IN ('done','failed')),
  order_id text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, import_id, row_number),
  FOREIGN KEY (org_id, import_id) REFERENCES public.imports(org_id, import_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS imports_user_created_idx ON public.imports(org_id,user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS import_rows_status_idx ON public.import_rows(org_id,import_id,status,row_number);
ALTER TABLE public.imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imports FORCE ROW LEVEL SECURITY;
ALTER TABLE public.import_rows FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.imports;
DROP POLICY IF EXISTS tenant_isolation ON public.import_rows;
CREATE POLICY tenant_isolation ON public.imports USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation ON public.import_rows USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE ALL ON public.imports, public.import_rows FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO mcp_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.imports, public.import_rows TO mcp_connector;
REVOKE TRUNCATE ON public.imports, public.import_rows FROM mcp_connector;
