# Elak Store

Next.js App Router storefront for Elak Multipurpose Ventures Ltd. Prices are whole Nigerian naira. Checkout creates an unpaid reservation and displays the store’s bank transfer instructions. Staff must independently check settlement before marking an order paid. There is no payment gateway or automatic bank verification.

## Local setup

1. Use Node 24 and npm. Run `npm ci`. Copy .env.example to .env.local. Use an empty PostgreSQL database and a dedicated test bank configuration.
2. Set DATABASE_URL to the provider's PostgreSQL connection string. Use TLS for remote connections and a pooled URL for the deployed app. Set SESSION_SECRET to an independently generated random secret of at least 32 characters. Generate it with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
3. Set BANK_NAME, BANK_ACCOUNT_NAME, BANK_ACCOUNT_NUMBER (10 digits) and STORE_EMAIL. Only use public receiving details intended for customers. Never enter a PIN, card details or banking credentials.
4. Run `npm run setup` against an empty database. The SQL is repeatable for this schema. For an existing database first back up and review column types and order item format. Use a direct database URL for schema changes if required. Temporarily set ADMIN_EMAIL and ADMIN_PASSWORD (14 characters minimum, 72 bytes maximum) locally, run `npm run setup -- --admin` once and remove both variables. Never commit .env.local.
5. Run `npm run dev` and open http://localhost:3000/admin/login. Create products with uploaded photos or public HTTPS image URLs. Use zero stock to suspend ordering. The checkout total is the sum of product prices. Include delivery in pricing if applicable.
6. Customers can bookmark their receipt URL. Treat it as a private link. Staff should match transfer narration and amount in the bank statement, then mark Paid, Dispatched and Delivered. Cancel unpaid orders to release stock. Confirm no funds arrived before cancellation. Reservations have no automatic expiry.

## Validation

Run `npm run lint`, `npm run typecheck`, `npm audit` and `npm run build`. For the integration suite run `npx playwright install chromium` or set CHROME_PATH to a local Chrome executable. Run `npm run test:checkout` with port 55439 free to validate order retries and rollback without a browser. Run `npm test` with ports 3329 and 55438 free. The suites use isolated PGlite PostgreSQL and fictional payment details. Optionally set ELAK_SCREENSHOT_DIR to an existing directory to capture mobile and desktop layouts during the browser suite. Real managed PostgreSQL concurrency remains a staging check.

## Vercel preview and release

Use the repository root, Next.js preset, Node 24, npm ci and npm run build. The backend runs as Next.js server actions and route handlers on Node. No separate API server is required. Use a separate managed PostgreSQL database for Preview. Run setup from a trusted workstation against that database before previewing. Set the six .env.example variables in Vercel Preview settings. Keep admin bootstrap credentials local. Do not expose secrets via NEXT_PUBLIC_ variables.

For an existing linked Vercel project, run `npx vercel link` then `npx vercel` from the development checkout for a preview. Avoid automatic production deployment on initial Git import. Verify /api/health returns HTTP 200 and repeat the complete checkout and staff workflow using test data. Verify separate clients are rate limited independently. Test concurrent reservations for the final unit on managed PostgreSQL. Check mobile layout, support email, bank details, prices and delivery terms.

After owner approval only, provision isolated production settings and backups, apply reviewed SQL, provision staff, load inventory, then promote the reviewed release. Roll back application code to the prior verified deployment if checks fail. Keep database backups and reconcile reservations before reversing any database changes.

## Structure

- src/app holds storefront, staff pages and readiness endpoint.
- src/actions.ts validates requests and executes parameterized transactional writes.
- src/db holds the lazy connection pool and Drizzle read models. schema.sql is the migration source of truth, including throttling data.
- setup.mjs applies SQL and optionally provisions an administrator. Do not run bootstrap at build time.



## Managing products

Sign in at /admin/login and choose Inventory → Add product. Choose a JPG, PNG or WebP image up to 3 MB and 30 megapixels, or provide an HTTPS URL. Uploaded photos are resized to fit 1200 pixels, encoded to WebP and stored separately in PostgreSQL. Photos are readable by visitors with storefront access. Only upload product images intended for publication. Use zero units for display-only items. Edit a product by opening its name under Inventory.

The development branch on Vercel Preview runs preview.mjs before building against the isolated Preview database. It applies additive schema changes and stores an independent random session key when needed. PREVIEW_ADMIN_VERIFIER is an optional branch-only base64url encoded bcrypt cost-12 verifier that seeds a staff account only when no admins exist. It does not rotate existing credentials. Production normally uses the manual setup above. For the first owner-approved Vercel catalogue launch only, the dedicated Supabase integration supplies `ELAK_STORE_POSTGRES_URL`. The production build applies the reviewed schema and zero-stock seed only when `ELAK_PRODUCTION_SETUP=1` is explicitly set for Production. It enables row-level security, revokes direct Data API access to store tables and sequences, and fails safely if active inventory exists. Remove this one-time setup flag after verification, before opening stock. Production uses its own `SESSION_SECRET` and receiving settings. No default staff account is created; provision an owner-controlled staff account separately before opening orders. `npm run test:production` verifies idempotence, RLS, role grants and stock protection.

## Checkout retries

Checkout validates item ID, price, quantity, customer details, and receipt format before taking a database connection. An identical retry with the same receipt reference returns the existing order, without reserving stock twice. A different order cannot reuse that reference. The transaction locks on the reference and updates stock in product-ID order; rollback restores stock if any item fails validation. Customers should use the existing receipt rather than creating a second order after a successful reservation.

## Opening catalogue

The four owner-supplied product photos are in public/products; catalogue.json holds the names, specifications, whole-naira prices and categories. Delivery is included in the listed prices. Delivery timelines must be confirmed with the store.

All four start with zero available preorder slots. To import them into a configured database, run `npm run setup -- --catalogue`. The two explicitly allowed Preview branches (development and codex/storefront-dashboard-redesign) import them at build time using the Preview-only database. Production is excluded. The catalogue import is idempotent by catalog_key; existing names and previously imported products are not overwritten. Staff can set preorder quantities and update prices or images from the dashboard when ready. A branch preview without accessible or populated inventory can display the four products read-only from the supplied catalogue; this does not create database records or enable ordering. Production must use an initialized database.

Store contact defaults are the owner-supplied public business phone/address. Optionally override STORE_PHONE and STORE_ADDRESS in Vercel. Set BANK_NAME, BANK_ACCOUNT_NAME and BANK_ACCOUNT_NUMBER securely in Vercel environment variables, never in the public repository. No payment occurs automatically. Confirm receipt against the bank statement before marking an order Paid.

Run `npm run test:catalogue` to check catalogue import, zero stock, images and idempotency, and `npm run test:catalogue-preview` with port 3330 free and Chromium available to check the read-only preview and contact page.

The production Supabase connection includes the public Supabase Root 2021 CA, retrieved from the project Database Settings, and preserves strict certificate and hostname verification. Never disable certificate verification to resolve a TLS error.

## Production first staff account

An owner-approved first-account activation is available at `/admin/setup` only while the database has no staff account and an unexpired activation configuration is set. Set `ELAK_ADMIN_SETUP_EMAIL`, `ELAK_ADMIN_SETUP_TOKEN_HASH` (SHA-256 of a random 32-character base64url code), and `ELAK_ADMIN_SETUP_EXPIRES_AT` (ISO 8601 timestamp) in the Production environment, then deploy. Share the raw code with the authorised owner only, separately from the URL; do not put it in Git or a URL. The owner enters the code and chooses a private password. Successful activation creates exactly one administrator and automatically closes the setup route. Remove the three settings after activation. The user can edit stock from the dashboard; leave stock at zero until ready to accept preorders.
