-- Cross-tenant RLS regression test. Run as the mcp_connector role on each Neon branch.
-- The script is transaction-scoped and leaves no test data behind.
BEGIN;
SELECT set_config('app.tenant_id','__step07_tenant_a__',true);
INSERT INTO public.company_settings (org_id,currency,fiscal_year_start,sales_threshold)
VALUES ('__step07_tenant_a__','USD',1,1000)
ON CONFLICT (org_id) DO UPDATE SET currency=EXCLUDED.currency;
SELECT set_config('app.tenant_id','__step07_tenant_b__',true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.company_settings WHERE org_id='__step07_tenant_a__') THEN
    RAISE EXCEPTION 'FAIL: tenant B can read tenant A settings';
  END IF;
  BEGIN
    INSERT INTO public.company_settings (org_id,currency,fiscal_year_start,sales_threshold)
    VALUES ('__step07_tenant_a__','USD',1,1000);
    RAISE EXCEPTION 'FAIL: tenant B can write tenant A settings';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- expected RLS violation
  END;
END
$$;
ROLLBACK;
