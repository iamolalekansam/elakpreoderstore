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
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS payment_status
varchar(30);

UPDATE orders
SET payment_status = CASE
    WHEN status IN ('Paid', 'Dispatched', 'Delivered')
    THEN 'Approved'
    ELSE 'Unpaid'
END
WHERE payment_status IS NULL;

ALTER TABLE orders
ALTER COLUMN payment_status SET DEFAULT 'Unpaid';

ALTER TABLE orders
ALTER COLUMN payment_status SET NOT NULL;

CREATE TABLE IF NOT EXISTS payment_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id integer NOT NULL REFERENCES orders(id),
    file_name text NOT NULL,
    mime_type varchar(100) NOT NULL,
    file_data bytea NOT NULL,
    file_size integer NOT NULL
        CHECK (file_size BETWEEN 1 AND 3145728),
    status varchar(30) NOT NULL DEFAULT 'Awaiting Approval'
        CHECK (status IN (
            'Awaiting Approval',
            'Approved',
            'Rejected'
        )),
    rejection_reason text,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    reviewed_by integer REFERENCES admin_users(id),
    CHECK (octet_length(file_data) = file_size),
    CHECK (mime_type IN (
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf'
    ))
);

CREATE INDEX IF NOT EXISTS payment_receipts_order_idx
ON payment_receipts(order_id);

CREATE UNIQUE INDEX IF NOT EXISTS payment_receipts_active_idx
ON payment_receipts(order_id)
WHERE status IN ('Awaiting Approval', 'Approved');

CREATE TABLE IF NOT EXISTS payment_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id integer NOT NULL REFERENCES orders(id),
    receipt_id uuid REFERENCES payment_receipts(id),
    action varchar(50) NOT NULL,
    previous_status varchar(30),
    new_status varchar(30) NOT NULL,
    admin_id integer REFERENCES admin_users(id),
    reason text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_audit_order_idx
ON payment_audit(order_id);

ALTER TABLE payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON payment_receipts FROM PUBLIC;
REVOKE ALL ON payment_audit FROM PUBLIC;

DO $$
DECLARE
    role_name text;
BEGIN
    FOR role_name IN
        SELECT rolname FROM pg_roles
        WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format(
            'REVOKE ALL ON payment_receipts, payment_audit FROM %I',
            role_name
        );
    END LOOP;
END $$;


DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'orders_payment_status_check'
          AND conrelid = 'orders'::regclass
    ) THEN
        ALTER TABLE orders
        ADD CONSTRAINT orders_payment_status_check
        CHECK (
            payment_status IN (
                'Unpaid',
                'Awaiting Approval',
                'Approved',
                'Rejected'
            )
        );
    END IF;
END $$;

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS archived_at timestamptz;
CREATE TABLE IF NOT EXISTS public.product_categories (
    name varchar(50) PRIMARY KEY CHECK (length(btrim(name)) > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.product_categories(name)
SELECT DISTINCT category FROM public.products WHERE length(btrim(category)) > 0
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.customer_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username varchar(50) NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9_.-]{2,49}$'),
    display_name varchar(100) NOT NULL,
    hashed_password text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customer_accounts(id);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipping_fee integer CHECK (shipping_fee >= 0);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipping_fee_updated_at timestamptz;
CREATE INDEX IF NOT EXISTS orders_customer_idx ON public.orders(customer_id, id DESC);

CREATE TABLE IF NOT EXISTS public.order_tracking_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id integer NOT NULL REFERENCES public.orders(id),
    status varchar(50) NOT NULL,
    staff_id integer NOT NULL REFERENCES public.admin_users(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_tracking_events_order_idx ON public.order_tracking_events(order_id, created_at);

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_tracking_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_categories, public.customer_accounts, public.order_tracking_events FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
    FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON public.product_categories, public.customer_accounts, public.order_tracking_events FROM %I', role_name);
    END LOOP;
END $$;

-- Existing inventory continues to behave as local stock. A zero quantity is
-- effectively out of stock, even when the configured availability is In Stock.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS availability text NOT NULL DEFAULT 'In Stock' CHECK (availability IN ('In Stock','Available for Pre-order','Out of Stock'));
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS arrival_months integer NOT NULL DEFAULT 3 CHECK (arrival_months BETWEEN 1 AND 24);
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS slug text;
CREATE OR REPLACE FUNCTION public.elak_product_slug() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL THEN
    NEW.slug := OLD.slug;
  ELSIF NEW.slug IS NULL THEN
    NEW.slug := coalesce(nullif(trim(both '-' from left(regexp_replace(lower(NEW.name), '[^a-z0-9]+', '-', 'g'), 100)), ''), 'product') || '-' || NEW.id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS elak_product_slug ON public.products;
CREATE TRIGGER elak_product_slug BEFORE INSERT OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.elak_product_slug();
UPDATE public.products SET slug = NULL WHERE slug IS NULL;
ALTER TABLE public.products ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_slug_unique ON public.products(slug);

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS order_type text NOT NULL DEFAULT 'regular' CHECK (order_type IN ('regular','preorder'));
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS arrival_months integer CHECK (arrival_months BETWEEN 1 AND 24);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS terms_version text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS terms_text text;
CREATE INDEX IF NOT EXISTS orders_type_idx ON public.orders(order_type,id DESC);

CREATE TABLE IF NOT EXISTS public.order_payments (
  order_id integer NOT NULL REFERENCES public.orders(id),
  payment_type text NOT NULL CHECK (payment_type IN ('product','international_shipping','local_delivery')),
  amount integer CHECK (amount >= 0),
  status varchar(30) NOT NULL CHECK (status IN ('Awaiting Fee','Unpaid','Awaiting Approval','Approved','Rejected')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id,payment_type),
  CHECK ((amount IS NULL) = (status = 'Awaiting Fee')),
  CHECK (payment_type <> 'product' OR amount > 0)
);

-- The legacy product payment status is retained for existing clients and orders.
-- Keep the product obligation synchronized for old and new orders.
CREATE OR REPLACE FUNCTION public.elak_sync_product_payment() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.order_payments(order_id,payment_type,amount,status)
  VALUES (NEW.id,'product',NEW.total,NEW.payment_status)
  ON CONFLICT (order_id,payment_type) DO UPDATE
    SET amount=excluded.amount,status=excluded.status,updated_at=now()
    WHERE order_payments.amount IS DISTINCT FROM excluded.amount OR order_payments.status IS DISTINCT FROM excluded.status;
  IF NEW.order_type = 'preorder' THEN
    INSERT INTO public.order_payments(order_id,payment_type,amount,status)
    VALUES (NEW.id,'international_shipping',NULL,'Awaiting Fee'),(NEW.id,'local_delivery',NULL,'Awaiting Fee')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS elak_sync_product_payment ON public.orders;
CREATE TRIGGER elak_sync_product_payment AFTER INSERT OR UPDATE OF total,payment_status,order_type ON public.orders FOR EACH ROW EXECUTE FUNCTION public.elak_sync_product_payment();
INSERT INTO public.order_payments(order_id,payment_type,amount,status)
SELECT id,'product',total,payment_status FROM public.orders ON CONFLICT DO NOTHING;
INSERT INTO public.order_payments(order_id,payment_type,amount,status)
SELECT id,kind,NULL,'Awaiting Fee' FROM public.orders CROSS JOIN (VALUES ('international_shipping'),('local_delivery')) AS t(kind) WHERE order_type='preorder' ON CONFLICT DO NOTHING;

ALTER TABLE public.payment_receipts ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT 'product' CHECK (payment_type IN ('product','international_shipping','local_delivery'));
ALTER TABLE public.payment_audit ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT 'product' CHECK (payment_type IN ('product','international_shipping','local_delivery'));
-- Snapshot the amount that staff must match against the transfer. Legacy
-- receipts all represented product payments; their existing order total is safe.
ALTER TABLE public.payment_receipts ADD COLUMN IF NOT EXISTS expected_amount integer CHECK (expected_amount >= 0);
UPDATE public.payment_receipts r SET expected_amount=o.total FROM public.orders o
WHERE r.order_id=o.id AND r.payment_type='product' AND r.expected_amount IS NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='payment_receipts_obligation_fk' AND conrelid='public.payment_receipts'::regclass) THEN
    ALTER TABLE public.payment_receipts ADD CONSTRAINT payment_receipts_obligation_fk FOREIGN KEY (order_id,payment_type) REFERENCES public.order_payments(order_id,payment_type);
  END IF;
END $$;

-- Replace only the legacy index, never records; keep its name for older schema replays.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='payment_receipts_active_idx' AND indexdef NOT LIKE '%payment_type%') THEN
    DROP INDEX public.payment_receipts_active_idx;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS payment_receipts_active_idx ON public.payment_receipts(order_id,payment_type) WHERE status IN ('Awaiting Approval','Approved');
ALTER TABLE public.order_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_payments FROM PUBLIC;
DO $$ DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
    EXECUTE format('REVOKE ALL ON public.order_payments FROM %I',role_name);
  END LOOP;
END $$;
COMMIT;
