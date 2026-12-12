CREATE TABLE staging.sales_1nf AS
SELECT org_id,order_id,line_no,order_date,customer_name,customer_email,customer_city,product_name,category_name,catalog_price,quantity FROM staging.flat_sales
UNION ALL
SELECT org_id,order_id,line_no,order_date,customer_name,customer_email,customer_city,trim(split_part(multi_product_cell,',',1)),'Drinkware',18,1 FROM staging.flat_sales WHERE multi_product_cell IS NOT NULL
UNION ALL
SELECT org_id,order_id,line_no,order_date,customer_name,customer_email,customer_city,trim(split_part(multi_product_cell,',',2)),'Bags',14,1 FROM staging.flat_sales WHERE multi_product_cell IS NOT NULL;
