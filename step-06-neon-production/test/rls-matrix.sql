-- Execute with the mcp_connector role. Each block is an independent request transaction.
BEGIN;
SELECT set_config('app.tenant_id', '', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.orders) OR EXISTS (SELECT 1 FROM public.customers)
     OR EXISTS (SELECT 1 FROM public.products) OR EXISTS (SELECT 1 FROM public.categories)
     OR EXISTS (SELECT 1 FROM public.order_items) THEN
    RAISE EXCEPTION 'RLS must fail closed when no tenant is set';
  END IF;
END $$;
COMMIT;

-- Repeat for two real organization IDs from the D1 membership table / seed data.
-- Replace the example values with the two test tenants in the isolated dev branch.
BEGIN;
SELECT set_config('app.tenant_id', 'TENANT_A', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.customers WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.products WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.categories WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.order_items WHERE org_id <> current_setting('app.tenant_id', true)) THEN
    RAISE EXCEPTION 'Tenant A can see foreign rows';
  END IF;
END $$;
COMMIT;

BEGIN;
SELECT set_config('app.tenant_id', 'TENANT_B', true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.customers WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.products WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.categories WHERE org_id <> current_setting('app.tenant_id', true))
     OR EXISTS (SELECT 1 FROM public.order_items WHERE org_id <> current_setting('app.tenant_id', true)) THEN
    RAISE EXCEPTION 'Tenant B can see foreign rows';
  END IF;
END $$;
COMMIT;

-- Run as owner/CI verifier:
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_connector'
             AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) THEN
    RAISE EXCEPTION 'Connector role is over-privileged';
  END IF;
  IF has_table_privilege('mcp_connector','public.orders','TRUNCATE') THEN
    RAISE EXCEPTION 'Connector must not have TRUNCATE';
  END IF;
END $$;
