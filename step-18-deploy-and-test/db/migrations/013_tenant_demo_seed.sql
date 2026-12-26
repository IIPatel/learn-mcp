-- Provision the demo Stockroom fixture for a newly created tenant.
-- Run as the database migration owner on BOTH shared and enterprise databases.
-- The function is the only cross-tenant read path; normal app queries remain RLS-scoped.
CREATE OR REPLACE FUNCTION public.seed_tenant_demo(target_org text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, staging
SET row_security = off
AS $$
DECLARE
  copied_customers integer := 0;
  copied_categories integer := 0;
  copied_products integer := 0;
  copied_orders integer := 0;
  copied_items integer := 0;
BEGIN
  IF target_org IS NULL OR length(trim(target_org)) = 0 OR target_org = 'demo-stockroom' THEN
    RAISE EXCEPTION 'A non-demo tenant organization ID is required';
  END IF;

  -- Serialize concurrent sign-ins and signup callbacks for this organization.
  PERFORM pg_advisory_xact_lock(hashtext(target_org), 18);

  -- Idempotency: a partially or fully provisioned tenant is never overwritten.
  IF EXISTS (SELECT 1 FROM public.customers WHERE org_id = target_org)
     OR EXISTS (SELECT 1 FROM public.categories WHERE org_id = target_org)
     OR EXISTS (SELECT 1 FROM public.products WHERE org_id = target_org)
     OR EXISTS (SELECT 1 FROM public.orders WHERE org_id = target_org) THEN
    INSERT INTO public.company_settings (org_id) VALUES (target_org) ON CONFLICT (org_id) DO NOTHING;
    INSERT INTO public.company_playbook (org_id) VALUES (target_org) ON CONFLICT (org_id) DO NOTHING;
    RETURN jsonb_build_object('organizationId', target_org, 'alreadySeeded', true);
  END IF;

  INSERT INTO public.customers (org_id, customer_id, full_name, email, city)
    SELECT target_org, customer_id, full_name, email, city
    FROM public.customers WHERE org_id = 'demo-stockroom'
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS copied_customers = ROW_COUNT;

  INSERT INTO public.categories (org_id, category_id, category_name)
    SELECT target_org, category_id, category_name
    FROM public.categories WHERE org_id = 'demo-stockroom'
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS copied_categories = ROW_COUNT;

  INSERT INTO public.products (org_id, product_id, category_id, product_name, catalog_price, description, description_embedding)
    SELECT target_org, product_id, category_id, product_name, catalog_price, description, description_embedding
    FROM public.products WHERE org_id = 'demo-stockroom'
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS copied_products = ROW_COUNT;

  INSERT INTO public.orders (org_id, order_id, customer_id, order_date)
    SELECT target_org, order_id, customer_id, order_date
    FROM public.orders WHERE org_id = 'demo-stockroom'
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS copied_orders = ROW_COUNT;

  INSERT INTO public.order_items (org_id, order_id, line_no, product_id, quantity, unit_price)
    SELECT target_org, order_id, line_no, product_id, quantity, unit_price
    FROM public.order_items WHERE org_id = 'demo-stockroom'
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS copied_items = ROW_COUNT;

  INSERT INTO staging.flat_sales
    (org_id, order_id, line_no, order_date, customer_name, customer_email, customer_city, product_name, category_name, catalog_price, quantity, multi_product_cell)
    SELECT target_org, order_id, line_no, order_date, customer_name, customer_email, customer_city, product_name, category_name, catalog_price, quantity, multi_product_cell
    FROM staging.flat_sales WHERE org_id = 'demo-stockroom'
    ON CONFLICT DO NOTHING;

  INSERT INTO staging.sales_1nf
    (org_id, order_id, line_no, order_date, customer_name, customer_email, customer_city, product_name, category_name, catalog_price, quantity)
    SELECT target_org, order_id, line_no, order_date, customer_name, customer_email, customer_city, product_name, category_name, catalog_price, quantity
    FROM staging.sales_1nf WHERE org_id = 'demo-stockroom';

  INSERT INTO public.company_settings (org_id) VALUES (target_org) ON CONFLICT (org_id) DO NOTHING;
  INSERT INTO public.company_playbook (org_id) VALUES (target_org) ON CONFLICT (org_id) DO NOTHING;

  RETURN jsonb_build_object(
    'organizationId', target_org,
    'alreadySeeded', false,
    'customers', copied_customers,
    'categories', copied_categories,
    'products', copied_products,
    'orders', copied_orders,
    'orderItems', copied_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.seed_tenant_demo(text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_connector') THEN
    GRANT EXECUTE ON FUNCTION public.seed_tenant_demo(text) TO mcp_connector;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_enterprise_connector') THEN
    GRANT EXECUTE ON FUNCTION public.seed_tenant_demo(text) TO mcp_enterprise_connector;
  END IF;
END;
$$;
