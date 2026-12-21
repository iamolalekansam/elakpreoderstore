BEGIN;
CREATE TABLE IF NOT EXISTS products (
 id serial PRIMARY KEY, name text NOT NULL, price integer NOT NULL CHECK(price>0),
 description text, category varchar(50) NOT NULL, variants jsonb DEFAULT '[]',
 images text[], stock integer NOT NULL DEFAULT 0 CHECK(stock>=0), created_at timestamp DEFAULT now()
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS catalog_key text;
CREATE UNIQUE INDEX IF NOT EXISTS products_catalog_key ON products(catalog_key);
CREATE TABLE IF NOT EXISTS orders (
 id serial PRIMARY KEY, customer_name text NOT NULL, customer_phone text NOT NULL,
 delivery_address text NOT NULL, items jsonb NOT NULL, total integer NOT NULL CHECK(total>0),
 status varchar(50) NOT NULL DEFAULT 'Pending Payment', created_at timestamp DEFAULT now()
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reference uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS orders_reference ON orders(reference);
CREATE TABLE IF NOT EXISTS admin_users(id serial PRIMARY KEY,email text NOT NULL UNIQUE,hashed_password text NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(bucket text PRIMARY KEY, hits integer NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS product_photos(product_id integer PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE, version uuid NOT NULL UNIQUE, data bytea NOT NULL);
COMMIT;

