BEGIN;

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
