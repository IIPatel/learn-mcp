-- Step 08: pgvector semantic search. Run as the migration owner on every tenant database.
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS description_embedding vector(1024);
UPDATE public.products SET description = CASE
  WHEN product_name ILIKE '%thermal bottle%' THEN 'Insulated stainless steel thermal bottle designed to keep drinks hot or cold while commuting, travelling or outdoors.'
  WHEN product_name ILIKE '%canvas tote%' THEN 'Reusable canvas tote bag for carrying groceries, books and everyday essentials.'
  WHEN product_name ILIKE '%desk lamp%' THEN 'Adjustable LED desk lamp for focused reading, studying and office work.'
  WHEN product_name ILIKE '%notebook set%' THEN 'Multi-notebook stationery set for note-taking, journaling and planning.'
  WHEN product_name ILIKE '%vaccine%' OR product_name ILIKE '%cold%' THEN 'Temperature-controlled cold storage equipment for vaccines and sensitive medical products.'
  WHEN product_name ILIKE '%freezer%' THEN 'Commercial freezer for low-temperature storage.'
  WHEN product_name ILIKE '%cool%' THEN 'Refrigerated cooling equipment for temperature-sensitive goods.'
  ELSE 'General stockroom product: ' || product_name || '. See the product catalog for its listed name and price.'
END WHERE description = '';
CREATE TABLE IF NOT EXISTS public.policy_documents (
  org_id text NOT NULL, document_id text NOT NULL, document_name text NOT NULL,
  version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, document_id)
);
CREATE TABLE IF NOT EXISTS public.policy_passages (
  org_id text NOT NULL, document_id text NOT NULL, line integer NOT NULL CHECK (line > 0),
  content text NOT NULL CHECK (length(trim(content)) > 0), embedding vector(1024) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (org_id, document_id, line),
  FOREIGN KEY (org_id, document_id) REFERENCES public.policy_documents(org_id, document_id) ON DELETE CASCADE
);
ALTER TABLE public.policy_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.policy_documents;
CREATE POLICY tenant_isolation ON public.policy_documents USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
ALTER TABLE public.policy_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_passages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.policy_passages;
CREATE POLICY tenant_isolation ON public.policy_passages USING (org_id = current_setting('app.tenant_id', true)) WITH CHECK (org_id = current_setting('app.tenant_id', true));
CREATE INDEX IF NOT EXISTS policy_passages_embedding_hnsw ON public.policy_passages USING hnsw (embedding vector_cosine_ops) WITH (m=16, ef_construction=64);
CREATE INDEX IF NOT EXISTS products_description_embedding_hnsw ON public.products USING hnsw (description_embedding vector_cosine_ops) WHERE description_embedding IS NOT NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_connector') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.policy_documents, public.policy_passages TO mcp_connector';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='mcp_enterprise_connector') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.policy_documents, public.policy_passages TO mcp_enterprise_connector';
  END IF;
END;
$$;
