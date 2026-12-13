-- Run this file as mcp_step08 against each Step 08 database.
BEGIN;
SET LOCAL ROLE mcp_step08;
SELECT set_config('app.tenant_id','0e55e3cc-dff0-40f2-9906-71cb35a0ebbf',true);
DO $$
DECLARE own_rows integer; foreign_rows integer;
BEGIN
  SELECT count(*) INTO own_rows FROM public.policy_passages;
  SELECT count(*) INTO foreign_rows FROM public.policy_passages WHERE org_id='demo-stockroom';
  IF own_rows <> 6 OR foreign_rows <> 0 THEN
    RAISE EXCEPTION 'Shared-tenant semantic isolation failed: own %, foreign %', own_rows, foreign_rows;
  END IF;
END $$;
SELECT set_config('app.tenant_id','demo-stockroom',true);
DO $$
DECLARE own_rows integer; foreign_rows integer;
BEGIN
  SELECT count(*) INTO own_rows FROM public.policy_passages;
  SELECT count(*) INTO foreign_rows FROM public.policy_passages WHERE org_id='0e55e3cc-dff0-40f2-9906-71cb35a0ebbf';
  IF own_rows <> 6 OR foreign_rows <> 0 THEN
    RAISE EXCEPTION 'Second-tenant semantic isolation failed: own %, foreign %', own_rows, foreign_rows;
  END IF;
END $$;
SELECT set_config('app.tenant_id','',true);
DO $$
DECLARE visible_rows integer;
BEGIN
  SELECT count(*) INTO visible_rows FROM public.policy_passages;
  IF visible_rows <> 0 THEN RAISE EXCEPTION 'Semantic search leaked rows without tenant context'; END IF;
END $$;
ROLLBACK;
