-- Step 10: company playbook data is tenant-scoped and never stored as executable instructions.
CREATE TABLE IF NOT EXISTS public.company_playbook (
  org_id text PRIMARY KEY,
  sales_target numeric(14,2) NOT NULL DEFAULT 10000.00 CHECK (sales_target >= 0 AND sales_target <= 1000000000),
  product_terms text NOT NULL DEFAULT 'No additional product terms configured.' CHECK (char_length(product_terms) <= 2000),
  sign_off_steps text NOT NULL DEFAULT 'Company administrator approval required for exceptions.' CHECK (char_length(sign_off_steps) <= 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_playbook ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_playbook FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.company_playbook;
CREATE POLICY tenant_isolation ON public.company_playbook
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE ALL ON public.company_playbook FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO mcp_step10_shared, mcp_step10_enterprise;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_playbook TO mcp_step10_shared, mcp_step10_enterprise;
REVOKE TRUNCATE ON public.company_playbook FROM mcp_step10_shared, mcp_step10_enterprise;
REVOKE CREATE ON SCHEMA public FROM mcp_step10_shared, mcp_step10_enterprise;
