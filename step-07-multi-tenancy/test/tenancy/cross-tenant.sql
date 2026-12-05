-- Step 07 cross-tenant database regression matrix.
-- Run against BOTH Step 07 Neon branches as the least-privilege mcp_step07 role:
--   psql "$STEP07_CONNECTOR_URL" -v ON_ERROR_STOP=1 -f test/tenancy/cross-tenant.sql
-- A uniquely named probe order is inserted and deleted inside the same DO
-- transaction. If an assertion fails, PostgreSQL rolls the whole DO statement back.
BEGIN;
DO $matrix$
DECLARE
  business_tables text[] := ARRAY['categories','customers','products','orders','order_items','company_settings'];
  tenant_a text := '0e55e3cc-dff0-40f2-9906-71cb35a0ebbf';
  tenant_b text := 'demo-stockroom';
  tenant_id text;
  table_name text;
  visible_rows bigint;
  tenant_rows bigint;
  probe_order_id text := 'step07-tenant-b-guess-probe';
  probe_customer_id text;
  role_super boolean;
  role_bypass boolean;
  write_blocked boolean := false;
BEGIN
  IF current_user <> 'mcp_step07' THEN
    RAISE EXCEPTION 'Run this matrix as mcp_step07, not %', current_user;
  END IF;

  SELECT rolsuper, rolbypassrls INTO role_super, role_bypass
  FROM pg_roles WHERE rolname = current_user;
  IF role_super OR role_bypass THEN
    RAISE EXCEPTION 'mcp_step07 must not be superuser or BYPASSRLS';
  END IF;

  FOREACH table_name IN ARRAY business_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = table_name
        AND c.relrowsecurity AND c.relforcerowsecurity
    ) THEN
      RAISE EXCEPTION 'RLS is not enabled and forced on public.%', table_name;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = table_name
        AND policyname = 'tenant_isolation'
        AND qual LIKE '%app.tenant_id%'
        AND with_check LIKE '%app.tenant_id%'
    ) THEN
      RAISE EXCEPTION 'Tenant USING/WITH CHECK policy missing on public.%', table_name;
    END IF;
  END LOOP;

  -- Both tenant fixtures are tested against every tenant-owned table.
  FOREACH tenant_id IN ARRAY ARRAY[tenant_a, tenant_b] LOOP
    PERFORM set_config('app.tenant_id', tenant_id, true);
    FOREACH table_name IN ARRAY business_tables LOOP
      EXECUTE format('SELECT count(*) FROM public.%I', table_name) INTO visible_rows;
      EXECUTE format('SELECT count(*) FROM public.%I WHERE org_id = $1', table_name)
        INTO tenant_rows USING tenant_id;
      IF visible_rows <> tenant_rows THEN
        RAISE EXCEPTION 'Tenant % sees foreign rows in public.% (visible %, own %)',
          tenant_id, table_name, visible_rows, tenant_rows;
      END IF;
    END LOOP;
  END LOOP;

  -- Plant a unique order in B, then guess its ID from A without an org predicate.
  PERFORM set_config('app.tenant_id', tenant_b, true);
  SELECT customer_id INTO probe_customer_id FROM public.customers LIMIT 1;
  IF probe_customer_id IS NULL THEN
    RAISE EXCEPTION 'Tenant B fixture has no customer for guessed-ID test';
  END IF;
  DELETE FROM public.orders WHERE order_id = probe_order_id;
  INSERT INTO public.orders (org_id, order_id, customer_id, order_date)
    VALUES (tenant_b, probe_order_id, probe_customer_id, CURRENT_DATE);
  PERFORM set_config('app.tenant_id', tenant_a, true);
  SELECT count(*) INTO visible_rows FROM public.orders WHERE order_id = probe_order_id;
  IF visible_rows <> 0 THEN
    RAISE EXCEPTION 'Tenant A can read tenant B order by guessed ID';
  END IF;
  PERFORM set_config('app.tenant_id', tenant_b, true);
  DELETE FROM public.orders WHERE order_id = probe_order_id;

  -- A cross-tenant write must be rejected by WITH CHECK.
  PERFORM set_config('app.tenant_id', tenant_a, true);
  BEGIN
    INSERT INTO public.company_settings (org_id, currency, fiscal_year_start, sales_threshold)
    VALUES (tenant_b, 'USD', 1, 1000);
  EXCEPTION WHEN insufficient_privilege THEN
    write_blocked := true;
  END;
  IF NOT write_blocked THEN
    RAISE EXCEPTION 'Tenant A was able to write tenant B company settings';
  END IF;

  -- An absent tenant context must fail closed across every tenant-owned table.
  PERFORM set_config('app.tenant_id', '', true);
  FOREACH table_name IN ARRAY business_tables LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', table_name) INTO visible_rows;
    IF visible_rows <> 0 THEN
      RAISE EXCEPTION 'Empty tenant context can read public.%', table_name;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS: two tenants x six tables; forced RLS; guessed order ID; cross-tenant write; empty context';
END
$matrix$;
ROLLBACK;
