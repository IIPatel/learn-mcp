CREATE TABLE staging.sales_2nf AS SELECT org_id,order_id,order_date,customer_email,customer_name,customer_city FROM staging.sales_1nf GROUP BY org_id,order_id,order_date,customer_email,customer_name,customer_city;
CREATE TABLE staging.product_facts_2nf AS SELECT org_id,product_name,category_name,catalog_price FROM staging.sales_1nf GROUP BY org_id,product_name,category_name,catalog_price;
CREATE TABLE staging.order_lines_2nf AS SELECT org_id,order_id,product_name,category_name,catalog_price,quantity FROM staging.sales_1nf;
