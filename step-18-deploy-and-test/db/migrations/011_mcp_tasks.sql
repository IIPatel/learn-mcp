-- Step 14: durable MCP Tasks state, scoped to the initiating company and user.
CREATE TABLE IF NOT EXISTS public.mcp_tasks (
  org_id text NOT NULL,
  task_id text NOT NULL,
  user_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('working','input_required','completed','cancelled','failed')),
  status_message text,
  input_requests jsonb,
  result jsonb,
  error jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, task_id)
);
CREATE INDEX IF NOT EXISTS mcp_tasks_user_updated_idx ON public.mcp_tasks(org_id,user_id,updated_at DESC);
ALTER TABLE public.mcp_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.mcp_tasks
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mcp_tasks TO mcp_connector;
