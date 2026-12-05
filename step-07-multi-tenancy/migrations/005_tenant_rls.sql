-- Step 06 / migration 005: enforce tenant isolation at the database boundary.
-- The mcp_connector role is provisioned separately with Neon read_write scope.
-- It must remain NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE and NOCREATEDB.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_connector') THEN
    RAISE EXCEPTION 'mcp_connector must be provisioned before this migration';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_connector' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'mcp_connector must be a least-privilege role without BYPASSRLS';
  END IF;
END
$$;

DO $$
DECLARE
  t text;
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

GRANT USAGE ON SCHEMA public TO mcp_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.categories, public.customers, public.products, public.orders, public.order_items
TO mcp_connector;

-- This role must never receive TRUNCATE or access to SECURITY DEFINER helpers.
-- The tenant context is transaction-local and must come from the verified auth token:
-- SELECT set_config('app.tenant_id', $1, true);
