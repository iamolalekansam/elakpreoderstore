import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = await PGlite.create();
try {
  const schema = await readFile("schema.sql", "utf8");
  const marker = "ALTER TABLE public.products ADD COLUMN IF NOT EXISTS archived_at";
  assert.ok(schema.includes(marker));
  await db.exec(schema.split(marker)[0] + "COMMIT;");
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    INSERT INTO products(name,price,category,stock) VALUES ('Existing bag',5000,'Travel',7);
    INSERT INTO admin_users(email,hashed_password) VALUES ('staff@example.invalid','test-only');
    INSERT INTO orders(customer_name,customer_phone,delivery_address,items,total,status,payment_status)
      VALUES ('Legacy customer','08000000000','Existing address','[]',5000,'Paid','Approved');
    INSERT INTO payment_receipts(order_id,file_name,mime_type,file_data,file_size,status,reviewed_by)
      VALUES (1,'test.png','image/png',decode('01','hex'),1,'Approved',1);
    INSERT INTO payment_audit(order_id,action,new_status,admin_id) VALUES (1,'Receipt Approved','Approved',1);
  `);
  const snapshot = async () => ({
    products: (await db.query("select id,name,price,category,stock from products")).rows,
    orders: (await db.query("select id,reference,customer_name,customer_phone,delivery_address,total,status,payment_status from orders")).rows,
    staff: (await db.query("select * from admin_users")).rows,
    receipts: (await db.query("select id,order_id,status,reviewed_by from payment_receipts")).rows,
    audits: (await db.query("select id,order_id,new_status,admin_id from payment_audit")).rows,
  });
  const before = await snapshot();
  const migration = await readFile("migrations/002_customer_tracking.sql","utf8");
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual((await db.query("select customer_id,shipping_fee from orders")).rows,[{customer_id:null,shipping_fee:null}]);
  assert.deepEqual((await db.query("select name from product_categories")).rows,[{name:"Travel"}]);
  const {rows} = await db.query("select relname,relrowsecurity from pg_class where relname in ('customer_accounts','product_categories','order_tracking_events')");
  assert.equal(rows.length,3);
  assert.ok(rows.every(r=>r.relrowsecurity));
  const grants = await db.query("select * from information_schema.role_table_grants where table_name in ('customer_accounts','product_categories','order_tracking_events') and grantee in ('anon','authenticated','service_role','PUBLIC')");
  assert.equal(grants.rows.length,0);
  console.log("PASS additive migration, safe replay, legacy product/order/receipt preservation and private tables");
} finally { await db.close(); }
