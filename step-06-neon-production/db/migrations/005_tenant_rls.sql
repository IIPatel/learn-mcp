-- Step 06 migration 005: force tenant isolation at the PostgreSQL boundary.
-- Apply with the owner/migration role, never with mcp_connector.
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.categories;
DROP POLICY IF EXISTS tenant_isolation ON public.customers;
DROP POLICY IF EXISTS tenant_isolation ON public.products;
DROP POLICY IF EXISTS tenant_isolation ON public.orders;
DROP POLICY IF EXISTS tenant_isolation ON public.order_items;
CREATE POLICY tenant_isolation ON public.categories USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation ON public.customers USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation ON public.products USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation ON public.orders USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
CREATE POLICY tenant_isolation ON public.order_items USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE ALL ON public.categories, public.customers, public.products, public.orders, public.order_items FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO mcp_connector;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories, public.customers, public.products, public.orders, public.order_items TO mcp_connector;
REVOKE TRUNCATE ON public.categories, public.customers, public.products, public.orders, public.order_items FROM mcp_connector;
REVOKE CREATE ON SCHEMA public FROM mcp_connector;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM mcp_connector;
