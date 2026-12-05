CREATE SCHEMA IF NOT EXISTS staging;
CREATE TABLE staging.flat_sales(org_id text NOT NULL,order_id text NOT NULL,line_no int NOT NULL,order_date date NOT NULL,customer_name text NOT NULL,customer_email text NOT NULL,customer_city text NOT NULL,product_name text NOT NULL,category_name text NOT NULL,catalog_price numeric(12,2) NOT NULL,quantity int NOT NULL,multi_product_cell text,PRIMARY KEY(org_id,order_id,line_no));
INSERT INTO staging.flat_sales
SELECT 'demo-stockroom','ORD-'||n,1,DATE '2025-01-01'+n*7,
(CASE c WHEN 1 THEN 'Amina Khan' WHEN 2 THEN 'Bilal Ahmed' WHEN 3 THEN 'Sara Malik' ELSE 'Noor Iqbal' END),
(CASE c WHEN 1 THEN 'amina@example.test' WHEN 2 THEN 'bilal@example.test' WHEN 3 THEN 'sara@example.test' ELSE 'noor@example.test' END),
(CASE WHEN c=1 AND n>30 THEN 'Lahore' WHEN c=1 THEN 'Karachi' WHEN c=2 THEN 'Lahore' ELSE 'Islamabad' END),
(CASE p WHEN 1 THEN 'Thermal Bottle' WHEN 2 THEN 'Canvas Tote' WHEN 3 THEN 'Desk Lamp' ELSE 'Notebook Set' END),
(CASE p WHEN 1 THEN 'Drinkware' WHEN 2 THEN 'Bags' WHEN 3 THEN 'Home' ELSE 'Stationery' END),
(CASE p WHEN 1 THEN 18 WHEN 2 THEN 14 WHEN 3 THEN 32 ELSE 9.5 END),1+n%3,
CASE WHEN n%11=0 THEN 'Thermal Bottle, Canvas Tote' END
FROM (SELECT n,1+n%4 c,1+n%4 p FROM generate_series(1,52)n) x;

-- A one-time customer makes the delete anomaly observable without deleting data.
INSERT INTO staging.flat_sales
(org_id,order_id,line_no,order_date,customer_name,customer_email,customer_city,product_name,category_name,catalog_price,quantity)
VALUES ('demo-stockroom','ORD-ONE-OFF',1,DATE '2025-12-30','Layla Noor','layla@example.test','Multan','Notebook Set','Stationery',9.50,1);
