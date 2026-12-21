# ELAK customer accounts, tracking and inventory upgrade

## Changes
- Customer username/password registration and sign-in, separate secure customer session; guests can still check out.
- Signed-in orders attach to the authenticated account inside the stock reservation transaction. Existing guest orders remain guest orders and are not linked by phone number or reference alone.
- Account order detail and receipt submission require the matching session. Guest orders retain their existing private UUID reference workflow. Share guest order references only with the customer and staff.
- Account dashboard displays recent verified/rejected receipt notifications, including rejection reasons, and paginated order history. Reopening the dashboard refreshes the data; no outbound mail, SMS or WhatsApp delivery is configured.
- Staff can record supplier order, transit, arrival in Nigeria, dispatch and delivery. Paid local orders may still proceed directly to dispatch. Status changes are logged.
- Product price excludes shipping. Staff can enter a separately displayed fee after arrival (or dispatch/delivery); the fee is not automatically added to the product total, debited or marked paid.
- Staff can create new product types/categories and archive or restore items without deleting inventory, product photos or order history. Archived products cannot be purchased even from stale carts.
- Username/password v1 does not offer password recovery or verified contact details yet. Do not advertise email or WhatsApp notification delivery until a provider, verified contact flow and delivery queue have been implemented.

## Deployment order
1. Review this pull request, test results and `migrations/002_customer_tracking.sql`. Keep PR #2 separate.
2. Create and verify a fresh protected backup of the production database. Confirm database identity, expected row counts and the existing payment migration. Do not change production credentials.
3. Run **only** `migrations/002_customer_tracking.sql` in the PostgreSQL Database SQL Editor for the correct Supabase project. It creates new tables/columns only, is transactional and repeatable. Verify row counts and new RLS protections. Do not run `production.mjs` with production setup enabled on an active inventory.
4. Verify `ELAK_PRODUCTION_SETUP=0`, bank settings, existing production database connection and `SESSION_SECRET` (at least 32 characters). Keep previews isolated from live data. Merge the reviewed PR into main only after the migration is verified; Vercel will deploy from main.
5. Check /api/health, the original storefront/catalogue, customer signup/sign-in, account checkout, upload and staff review, order tracking, shipping fee, category creation, and product archive/restore with a designated test item. Existing customers' order references continue to work. Do not use real bank transfers for test receipts.
6. If the new app fails, roll back the Vercel deployment to the prior known-good app. Leave new database tables/columns intact; do not drop them or restore a backup over newer orders.

## Verification commands (isolated local database)
```sh
npm ci
npm run lint
npm run typecheck
npm run test:customer-migration
npm run test:checkout
npm run test:production
npm run test:catalogue
env -u DATABASE_URL -u ELAK_STORE_POSTGRES_URL -u VERCEL_ENV ELAK_PRODUCTION_SETUP=0 npx next build --webpack
npx playwright install chromium
npm test
npm run test:admin-setup
npm run test:catalogue-preview
```
