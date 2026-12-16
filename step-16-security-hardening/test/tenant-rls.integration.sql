-- Step 16 isolated PostgreSQL RLS integration fixture.
-- Runs only in the ephemeral GitHub Actions PostgreSQL service. No live tenant data.
DROP SCHEMA IF EXISTS step16_security_test CASCADE;
CREATE SCHEMA step16_security_test;
GRANT USAGE ON SCHEMA step16_security_test TO mcp_connector;

CREATE TABLE step16_security_test.customers (
  org_id text NOT NULL, customer_id text NOT NULL, full_name text NOT NULL,
  PRIMARY KEY (org_id, customer_id)
);
CREATE TABLE step16_security_test.products (
  org_id text NOT NULL, product_id text NOT NULL, product_name text NOT NULL,
  PRIMARY KEY (org_id, product_id)
);
CREATE TABLE step16_security_test.orders (
  org_id text NOT NULL, order_id text NOT NULL, customer_id text NOT NULL,
  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES step16_security_test.customers(org_id, customer_id)
);
CREATE TABLE step16_security_test.order_items (
  org_id text NOT NULL, order_id text NOT NULL, line_no integer NOT NULL,
  product_id text NOT NULL, quantity integer NOT NULL,
  PRIMARY KEY (org_id, order_id, line_no),
  FOREIGN KEY (org_id, order_id) REFERENCES step16_security_test.orders(org_id, order_id),
  FOREIGN KEY (org_id, product_id) REFERENCES step16_security_test.products(org_id, product_id)
);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['customers','products','orders','order_items'] LOOP
    EXECUTE format('ALTER TABLE step16_security_test.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE step16_security_test.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON step16_security_test.%I USING (org_id = current_setting(''app.tenant_id'', true)) WITH CHECK (org_id = current_setting(''app.tenant_id'', true))',
      table_name
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON step16_security_test.%I TO mcp_connector', table_name);
  END LOOP;
END $$;

-- Seed two synthetic tenants as the migration/fixture owner before switching roles.
INSERT INTO step16_security_test.customers VALUES
  ('tenant-a','customer-a','Synthetic Customer A'),
  ('tenant-b','customer-b','Synthetic Customer B');
INSERT INTO step16_security_test.products VALUES
  ('tenant-a','product-a','Synthetic Product A'),
  ('tenant-b','product-b','Synthetic Product B');
INSERT INTO step16_security_test.orders VALUES
  ('tenant-a','order-a','customer-a'),
  ('tenant-b','order-b','customer-b');
INSERT INTO step16_security_test.order_items VALUES
  ('tenant-a','order-a',1,'product-a',1),
  ('tenant-b','order-b',1,'product-b',1);

SET ROLE mcp_connector;
SELECT set_config('app.tenant_id','tenant-a',false);

DO $$
DECLARE table_name text; visible_rows integer;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['customers','products','orders','order_items'] LOOP
    EXECUTE format('SELECT count(*) FROM step16_security_test.%I', table_name) INTO visible_rows;
    IF visible_rows <> 1 THEN
      RAISE EXCEPTION 'tenant A should see exactly one row in %, saw %', table_name, visible_rows;
    END IF;
  END LOOP;
END $$;

-- Cross-tenant INSERTs must be rejected by WITH CHECK on every business table.
DO $$
BEGIN
  BEGIN INSERT INTO step16_security_test.customers VALUES ('tenant-b','attacker-customer','Injected'); RAISE EXCEPTION 'cross-tenant customer insert unexpectedly succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO step16_security_test.products VALUES ('tenant-b','attacker-product','Injected'); RAISE EXCEPTION 'cross-tenant product insert unexpectedly succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO step16_security_test.orders VALUES ('tenant-b','attacker-order','customer-b'); RAISE EXCEPTION 'cross-tenant order insert unexpectedly succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO step16_security_test.order_items VALUES ('tenant-b','order-b',2,'product-b',1); RAISE EXCEPTION 'cross-tenant order-item insert unexpectedly succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- A tenant-A caller cannot alter or delete tenant-B rows; RLS makes them invisible.
DO $$
DECLARE affected integer;
BEGIN
  UPDATE step16_security_test.customers SET full_name='Tampered' WHERE org_id='tenant-b';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'cross-tenant customer update affected % rows', affected; END IF;
  DELETE FROM step16_security_test.orders WHERE org_id='tenant-b';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'cross-tenant order delete affected % rows', affected; END IF;
END $$;

RESET ROLE;
DO $$
DECLARE protected_tables integer;
BEGIN
  SELECT count(*) INTO protected_tables
  FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='step16_security_test' AND c.relkind='r'
    AND c.relrowsecurity AND c.relforcerowsecurity;
  IF protected_tables <> 4 THEN RAISE EXCEPTION 'expected 4 FORCE-RLS tables, found %', protected_tables; END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='step16_security_test' AND policyname='tenant_isolation') <> 4 THEN
    RAISE EXCEPTION 'expected tenant isolation policy on all 4 business tables';
  END IF;
END $$;
DROP SCHEMA step16_security_test CASCADE;
