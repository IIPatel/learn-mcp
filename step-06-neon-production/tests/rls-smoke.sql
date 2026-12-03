-- Run this file as mcp_connector on the Step 06 branch.
-- Each tenant setting is transaction-local; never reuse a pooled connection's session state.
BEGIN;
SELECT set_config('app.tenant_id', '', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.orders) <> 0 THEN
    RAISE EXCEPTION 'RLS fail-closed check failed for orders';
  END IF;
  IF (SELECT count(*) FROM public.customers) <> 0 THEN
    RAISE EXCEPTION 'RLS fail-closed check failed for customers';
  END IF;
END
$$;
COMMIT;

BEGIN;
SELECT set_config('app.tenant_id', '0e55e3cc-dff0-40f2-9906-71cb35a0ebbf', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE org_id <> current_setting('app.tenant_id', true)) THEN
    RAISE EXCEPTION 'Tenant A can see a foreign order';
  END IF;
  IF EXISTS (SELECT 1 FROM public.customers WHERE org_id <> current_setting('app.tenant_id', true)) THEN
    RAISE EXCEPTION 'Tenant A can see a foreign customer';
  END IF;
END
$$;
COMMIT;

BEGIN;
SELECT set_config('app.tenant_id', 'demo-stockroom', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE org_id <> current_setting('app.tenant_id', true)) THEN
    RAISE EXCEPTION 'Tenant B can see a foreign order';
  END IF;
  IF EXISTS (SELECT 1 FROM public.customers WHERE org_id <> current_setting('app.tenant_id', true)) THEN
    RAISE EXCEPTION 'Tenant B can see a foreign customer';
  END IF;
END
$$;
COMMIT;

-- Role capability assertions (run as owner/CI verifier):
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_connector' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'mcp_connector has an elevated role attribute';
  END IF;
  IF has_table_privilege('mcp_connector','public.orders','TRUNCATE') THEN
    RAISE EXCEPTION 'mcp_connector must not have TRUNCATE';
  END IF;
END
$$;
