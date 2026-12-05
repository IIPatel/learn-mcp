-- UPDATE anomaly: the same email is stored with conflicting city values.
SELECT customer_email,array_agg(DISTINCT customer_city) AS city_values
FROM staging.flat_sales WHERE org_id='demo-stockroom'
GROUP BY customer_email HAVING count(DISTINCT customer_city)>1;

-- INSERT anomaly (read-only demonstration): the flat design has no independent
-- customer/product relation; every row requires an order, line, customer and product.
SELECT 'Cannot represent a customer-only row without fabricating an order/product row' AS anomaly;

-- DELETE anomaly: these customers have only one order row-group. Deleting that
-- last order from the flat table would also erase the only copy of their details.
SELECT customer_email,max(customer_name) AS customer_name,count(DISTINCT order_id) AS orders
FROM staging.flat_sales WHERE org_id='demo-stockroom'
GROUP BY customer_email HAVING count(DISTINCT order_id)=1;
