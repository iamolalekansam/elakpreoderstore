BEGIN;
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
