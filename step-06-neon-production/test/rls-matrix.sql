-- Step 06 automated tenant data matrix and database-boundary audit.
-- Run with psql using the actual mcp_connector role against the isolated Step 06 branch:
--   psql "$STEP06_CONNECTOR_URL" -v ON_ERROR_STOP=1 -f test/rls-matrix.sql
-- This file is intentionally read-only: no application rows are inserted, updated or deleted.

BEGIN;
DO $matrix$
DECLARE
  business_tables text[] := ARRAY['categories','customers','products','orders','order_items'];
  tenant_id text;
  test_tenants text[] := ARRAY['0e55e3cc-dff0-40f2-9906-71cb35a0ebbf','demo-stockroom'];
  visible_rows integer;
  table_name text;
  found_rows boolean;
  tenant_count integer;
  role_record record;
  policy_record record;
  view_record record;
  function_record record;
BEGIN
  IF current_user <> 'mcp_connector' THEN
    RAISE EXCEPTION 'Run this matrix as mcp_connector, not %', current_user;
  END IF;
  SELECT rolsuper,rolbypassrls,rolcreaterole,rolcreatedb INTO role_record
    FROM pg_roles WHERE rolname=current_user;
  IF role_record.rolsuper OR role_record.rolbypassrls OR role_record.rolcreaterole OR role_record.rolcreatedb THEN
    RAISE EXCEPTION 'mcp_connector has an elevated role attribute';
  END IF;

  FOREACH table_name IN ARRAY business_tables LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=table_name AND c.relkind='r'
        AND c.relrowsecurity AND c.relforcerowsecurity) THEN
      RAISE EXCEPTION 'RLS is not enabled and forced on public.%',table_name;
    END IF;
    SELECT * INTO policy_record FROM pg_policies
      WHERE schemaname='public' AND tablename=table_name AND policyname='tenant_isolation';
    IF NOT FOUND OR policy_record.qual IS NULL OR policy_record.with_check IS NULL
      OR position('app.tenant_id' in policy_record.qual)=0
      OR position('app.tenant_id' in policy_record.with_check)=0 THEN
      RAISE EXCEPTION 'Tenant policy on public.% needs tenant USING and WITH CHECK',table_name;
    END IF;
    IF has_table_privilege(current_user,format('public.%I',table_name),'TRUNCATE') THEN
      RAISE EXCEPTION 'mcp_connector must not have TRUNCATE on public.%',table_name;
    END IF;
  END LOOP;

  FOR function_record IN
    SELECT p.oid::regprocedure AS signature FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef
      AND has_function_privilege(current_user,p.oid,'EXECUTE')
  LOOP
    RAISE EXCEPTION 'Connector can execute SECURITY DEFINER function %',function_record.signature;
  END LOOP;

  FOR view_record IN
    SELECT c.relname,c.relkind,c.reloptions FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('v','m')
      AND has_table_privilege(current_user,c.oid,'SELECT')
  LOOP
    IF view_record.relkind='m'
      OR NOT (COALESCE(view_record.reloptions,ARRAY[]::text[]) @> ARRAY['security_invoker=true']) THEN
      RAISE EXCEPTION 'Connector can read unsafe public view/materialized view %',view_record.relname;
    END IF;
  END LOOP;

  PERFORM set_config('app.tenant_id','',true);
  FOREACH table_name IN ARRAY business_tables LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I)',table_name) INTO found_rows;
    IF found_rows THEN RAISE EXCEPTION 'Empty tenant context can read public.%',table_name; END IF;
  END LOOP;

  SELECT count(DISTINCT org_id) INTO tenant_count FROM (
    SELECT org_id FROM public.categories UNION SELECT org_id FROM public.customers
    UNION SELECT org_id FROM public.products UNION SELECT org_id FROM public.orders
    UNION SELECT org_id FROM public.order_items
  ) tenants;
  IF tenant_count < 2 THEN RAISE EXCEPTION 'Need at least two seeded tenants; found %',tenant_count; END IF;

  FOR tenant_id IN SELECT DISTINCT org_id FROM (
    SELECT org_id FROM public.categories UNION SELECT org_id FROM public.customers
    UNION SELECT org_id FROM public.products UNION SELECT org_id FROM public.orders
    UNION SELECT org_id FROM public.order_items
  ) tenants LOOP
    PERFORM set_config('app.tenant_id',tenant_id,true);
    FOREACH table_name IN ARRAY business_tables LOOP
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE org_id <> $1)',table_name)
        INTO found_rows USING tenant_id;
      IF found_rows THEN RAISE EXCEPTION 'Tenant % can see foreign rows in public.%',tenant_id,table_name; END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS: connector role, forced RLS, USING/WITH CHECK, no TRUNCATE, no unsafe view/function, fail-closed context, % tenant(s), five business tables',cardinality(test_tenants);
END
$matrix$;
ROLLBACK;  -- The connector role cannot enumerate tenants while the context is empty.
  -- These are the two seeded demo organizations used for the Step 06 fixture.
  FOREACH tenant_id IN ARRAY test_tenants LOOP
    PERFORM set_config('app.tenant_id',tenant_id,true);
    SELECT (SELECT count(*) FROM public.categories)
         + (SELECT count(*) FROM public.customers)
         + (SELECT count(*) FROM public.products)
         + (SELECT count(*) FROM public.orders)
         + (SELECT count(*) FROM public.order_items)
      INTO visible_rows;
    IF visible_rows = 0 THEN
      RAISE EXCEPTION 'Test tenant % has no visible fixture rows; verify seed data/branch',tenant_id;
    END IF;
    FOREACH table_name IN ARRAY business_tables LOOP
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE org_id <> $1)',table_name)
        INTO found_rows USING tenant_id;
      IF found_rows THEN RAISE EXCEPTION 'Tenant % can see foreign rows in public.%',tenant_id,table_name; END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS: connector role, forced RLS, USING/WITH CHECK, no TRUNCATE, no unsafe view/function, fail-closed context, % tenant(s), five business tables',tenant_count;
END
$matrix$;
ROLLBACK;
