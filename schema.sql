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

COMMIT;
