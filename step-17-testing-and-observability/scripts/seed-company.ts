import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
const target = process.env.TARGET_ORG_ID;

if (!url || !target) {
  throw new Error("Set DATABASE_URL and TARGET_ORG_ID (the exact organization ID from the Step 11 D1 membership).");
}
if (target === "demo-stockroom") {
  throw new Error("TARGET_ORG_ID cannot be the demo source tenant.");
}
if (!/^[0-9a-f-]{36}$/i.test(target)) {
  throw new Error("TARGET_ORG_ID must be the UUID copied from the Step 11 D1 organization record.");
}

const sql = neon(url);
const [existing] = await sql`
  SELECT
    (SELECT count(*)::int FROM customers WHERE org_id = ${target}) AS customers,
    (SELECT count(*)::int FROM categories WHERE org_id = ${target}) AS categories,
    (SELECT count(*)::int FROM products WHERE org_id = ${target}) AS products,
    (SELECT count(*)::int FROM orders WHERE org_id = ${target}) AS orders
`;

if (Object.values(existing).some((count) => Number(count) > 0)) {
  throw new Error("This company already has sales data. Refusing to merge or overwrite it.");
}

await sql.transaction([
  sql`INSERT INTO customers (org_id,customer_id,full_name,email,city)
       SELECT ${target},customer_id,full_name,email,city FROM customers WHERE org_id='demo-stockroom'`,
  sql`INSERT INTO categories (org_id,category_id,category_name)
       SELECT ${target},category_id,category_name FROM categories WHERE org_id='demo-stockroom'`,
  sql`INSERT INTO products (org_id,product_id,category_id,product_name,catalog_price,description,description_embedding)
       SELECT ${target},product_id,category_id,product_name,catalog_price,description,description_embedding
       FROM products WHERE org_id='demo-stockroom'`,
  sql`INSERT INTO orders (org_id,order_id,customer_id,order_date)
       SELECT ${target},order_id,customer_id,(order_date + INTERVAL '1 year')::date FROM orders WHERE org_id='demo-stockroom'`,
  sql`INSERT INTO order_items (org_id,order_id,line_no,product_id,quantity,unit_price)
       SELECT ${target},order_id,line_no,product_id,quantity,unit_price FROM order_items WHERE org_id='demo-stockroom'`,
  sql`INSERT INTO staging.flat_sales (org_id,order_id,line_no,order_date,customer_name,customer_email,customer_city,product_name,category_name,catalog_price,quantity,multi_product_cell)
       SELECT ${target},order_id,line_no,(order_date + INTERVAL '1 year')::date,customer_name,customer_email,customer_city,product_name,category_name,catalog_price,quantity,multi_product_cell
       FROM staging.flat_sales WHERE org_id='demo-stockroom'`,
  sql`INSERT INTO staging.sales_1nf (org_id,order_id,line_no,order_date,customer_name,customer_email,customer_city,product_name,category_name,catalog_price,quantity)
       SELECT ${target},order_id,line_no,(order_date + INTERVAL '1 year')::date,customer_name,customer_email,customer_city,product_name,category_name,catalog_price,quantity
       FROM staging.sales_1nf WHERE org_id='demo-stockroom'`,
]);

console.log("Provisioned demo catalog and sales fixtures for company", target);
