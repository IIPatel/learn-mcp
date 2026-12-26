-- Step 18 enterprise-tier database permissions.
-- The dedicated role exists only on enterprise Neon branches; shared branches skip this block.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mcp_enterprise_connector') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO mcp_enterprise_connector';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON
      public.customers, public.categories, public.products, public.orders, public.order_items,
      public.company_settings, public.company_playbook, public.policy_documents, public.policy_passages,
      public.imports, public.import_rows, public.report_jobs, public.mcp_tasks, public.event_outbox
      TO mcp_enterprise_connector';
    EXECUTE 'REVOKE TRUNCATE ON
      public.customers, public.categories, public.products, public.orders, public.order_items,
      public.company_settings, public.company_playbook, public.policy_documents, public.policy_passages,
      public.imports, public.import_rows, public.report_jobs, public.mcp_tasks, public.event_outbox
      FROM mcp_enterprise_connector';
    EXECUTE 'REVOKE CREATE ON SCHEMA public FROM mcp_enterprise_connector';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.seed_tenant_demo(text) TO mcp_enterprise_connector';
  END IF;
END;
$$;
