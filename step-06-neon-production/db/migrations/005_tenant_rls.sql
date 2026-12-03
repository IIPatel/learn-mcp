-- Step 06 migration 005: force tenant isolation at the PostgreSQL boundary.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_connector') THEN
    RAISE EXCEPTION 'Create the mcp_connector role before applying this migration';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_connector'
             AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'mcp_connector must not have elevated role attributes';
  END IF;
END
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['categories','customers','products','orders','order_items'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I USING (org_id = current_setting(''app.tenant_id'', true)) WITH CHECK (org_id = current_setting(''app.tenant_id'', true))',
      t
    );
  END LOOP;
END
$$;

REVOKE ALL ON public.categories, public.customers, public.products, public.orders, public.order_items FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO mcp_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.categories, public.customers, public.products, public.orders, public.order_items
TO mcp_connector;
REVOKE TRUNCATE ON public.categories, public.customers, public.products, public.orders, public.order_items FROM mcp_connector;
REVOKE CREATE ON SCHEMA public FROM mcp_connector;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM mcp_connector;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
             WHERE n.nspname='public' AND p.prosecdef) THEN
    RAISE EXCEPTION 'Review SECURITY DEFINER functions before enabling connector access';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname='public') THEN
    RAISE EXCEPTION 'Review public views and require security_invoker before connector access';
  END IF;
END
$$;
