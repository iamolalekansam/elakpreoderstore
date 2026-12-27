# ELAK Store V2 — implementation and release report

## Release status

Base source: GitHub archive commit `50eba588e4414f1abd719c732acf15454b107c30` (customer tracking, payment receipts and product management merged). Development was completed on an isolated local branch named `codex/preorder-product-sharing-v2`. The remote GitHub branch was not modified by this workspace; the owner already created that branch in Codespaces. No production database, Vercel project, live payments, credentials or customer data were accessed or changed.

This is a locally tested release candidate, not authorization to merge or deploy. Review and staging acceptance are required before touching production.

## What changed

- Product availability now has three administrator-configurable values. In Stock still requires positive local stock; Out of Stock always prevents purchase; Available for Pre-order never decrements local inventory. The default arrival estimate is three months and may be adjusted (1–24 months).
- Each product has a unique, name-based, ID-suffixed immutable slug. Existing products are backfilled; changing a name does not change its slug. Old `/product?id=...` links still work. New `/product/<slug>` URLs have canonical, Open Graph and X metadata. The product detail adds Copy link and WhatsApp, Facebook, X and Telegram share actions.
- Checkout validates prices, availability, inventory, ownership and agreement server-side inside the order transaction. A mixed cart offers separate checkout groups; the unpurchased group stays in the cart. A crafted mixed order is rejected and rolled back. Each pre-order snapshots item prices/arrival estimates, the maximum arrival estimate, agreement text/version and timestamp.
- Product, international shipping and local delivery have independent obligations, statuses, receipts and audit history for new pre-orders. The product obligation also covers existing regular orders. Existing receipt status remains synchronized using the legacy order payment_status field. Fee amounts are NULL until announced, not zero. Known outstanding balances include unverified announced charges; unannounced charges are counted separately. An explicitly entered zero fee is recorded as waived/approved and audited. Receipt uploads require a positive announced amount and an eligible state; an order-level lock and per-stage active receipt index prevent duplicate submissions/reviews. A receipt amount snapshot identifies the amount being verified. Exact active receipt evidence cannot be reused across payment types for the same order; staff must still match each actual bank transfer. JPG, PNG and WebP validation and the 3 MB limit were preserved. Existing receipt downloads remain staff-only.
- Ten pre-order milestones are displayed on the admin and customer tracking pages. Product verification advances the first milestone; communicating each fee advances its corresponding milestone. International shipment requires approved international shipping; ready for dispatch requires all three obligations approved. Fee edits are permitted at the relevant stage until a receipt is pending or approved. Delivered orders cannot advance or change fees.
- Admins have order-type filters, pre-order counts, payment-specific controls, fee and tracking controls, outstanding balances, availability, arrival estimate and copy-link controls. Filtered dashboard lists and pagination remain server-side.
- Customer account ownership checks and the previous guest private UUID reference flow are preserved. Fee communication and approval/rejection notifications are in the order/account interface; no external SMS, WhatsApp or email notification service was added. Pre-orders cancelled before verified product payment do not restore inventory because none was deducted.

## Changed files

| Path | Change |
|---|---|
| `migrations/003_preorder_product_sharing.sql` | Additive transactional migration, stable slug trigger, payment obligations, receipt/audit stage columns, expected amount, RLS, grants, index and FK |
| `schema.sql` | Same V2 migration included for new/isolated installations |
| `src/db/schema.ts` | Drizzle product and order fields |
| `src/store.ts` | Shared availability, terms, milestone and obligation helpers |
| `src/checkout.ts` | Transactional checkout, no preorder stock decrement, agreement snapshot and three payment records via DB trigger |
| `src/actions.ts` | Availability, fee, tracking and receipt stage logic with authorization, concurrency and audit |
| `src/app/page.tsx` | Availability badges, product links, estimate and share controls on storefront and legacy detail |
| `src/app/product/[slug]/page.tsx` | Permanent product details and dynamic metadata |
| `src/app/product/share.tsx` | Clipboard and social sharing |
| `src/app/basket.tsx` | Separate cart groups, terms and confirmation cleanup |
| `src/app/checkout/page.tsx` | Group selection and safe checkout redirect handling |
| `src/app/admin/dashboard/page.tsx` | V2 admin controls, filters and balances |
| `src/app/order-confirmation/page.tsx` | Private customer milestone tracking and outstanding payment overview |
| `src/app/order-confirmation/receipt-form.tsx` | Stage-specific receipt forms, statuses and unknown fee state |
| `src/app/account/page.tsx` | Type labels and payment-specific notifications |
| `src/app/globals.css` | Responsive share and payment layout |
| `.env.example` | Optional canonical public URL |
| `tsconfig.json` | Support explicit TypeScript imports in Node integration tests |
| `package.json` | New `test:v2` script; no added production dependencies |
| `test-v2.mjs` | V2 SQL and browser integration suite |
| `test.mjs`, `test-catalogue-preview.mjs` | Updated expected public route/availability label; existing regression coverage preserved |
| `ELAK_V2_IMPLEMENTATION.md` | This report |

No real data, secrets, environment files, photos, catalogue, dependency versions or previous migrations were removed. The legacy one-active-receipt index is replaced transactionally by a stage-specific unique index of the same name; no records/tables are dropped. The migration is designed to replay safely even after three approved receipts exist.

## Install onto the existing feature branch

From Codespaces, after uploading `ELAK-Store-V2.patch` to the repository root (or extracting just that file from the delivery ZIP):
```bash
git switch codex/preorder-product-sharing-v2
git status
git apply --check ELAK-Store-V2.patch
git apply ELAK-Store-V2.patch
git diff --check
git status
```
If the check fails, do not force or reset the branch. Send the error for review. The patch matches the supplied 50eba58 source. Do not stage the patch file/ZIP itself, .env files or node_modules. After applying, the uploaded patch is an untracked delivery artifact; store it elsewhere before committing.

## Test results (final revision)

Node 24.24.0, Next 16.5.3, PGlite isolated PostgreSQL-compatible fixtures, Next production build and Chromium 158.0.8127.0. npm installed the existing locked dependencies. Standard Playwright Chromium download returned 403; a separate temporary serverless Chromium binary was used successfully, without altering project dependencies.

| Verification | Result |
|---|---|
| npm ci | PASS |
| npm run lint | PASS |
| npm run typecheck | PASS |
| production webpack build with DB variables unset and production setup disabled | PASS |
| npm run test:checkout | PASS — regular checkout, exact retries, conflicting replays, sold-out, rollback, archive and ownership |
| npm run test:customer-migration | PASS — legacy data/receipt and RLS preservation |
| npm run test:production | PASS — CA and isolated schema/security/inventory tests |
| npm run test:catalogue | PASS — supplied catalogue, prices, photos and safe replay |
| npm test | PASS — existing staff/admin, catalog, checkout, invalid receipts, receipt privacy, rejection/resubmission, duplicate concurrent review, audit, regular fulfilment/cancellation, customer accounts and ownership, tracking/fees, archival and responsive widths |
| npm run test:admin-setup | PASS |
| npm run test:catalogue-preview | PASS |
| npm run test:v2 | PASS — V2 migration replay, RLS, legacy preservation, unique stable slugs, terms/estimate, inventory, unavailable/mixed rollback, duplicate order, availability editing, product metadata, share URL targets, split checkout, three payment approvals, cross-stage proof reuse blocked, rejection/resubmission, ordered milestones, mobile overflow, migration replay with three approved receipts |

Tests used fictional data and local test database connections only. Social share targets were intercepted in the browser, not published. Actual platform link preview rendering, clipboard permission behavior across all devices, managed Supabase PostgreSQL concurrency, backups, Vercel environment and real bank settlement still require staging checks.

Reproduce:
```bash
npm ci
npm run lint
npm run typecheck
npm run test:checkout
npm run test:customer-migration
npm run test:production
npm run test:catalogue
env -u DATABASE_URL -u ELAK_STORE_POSTGRES_URL -u VERCEL_ENV ELAK_PRODUCTION_SETUP=0 npm run build
npx playwright install chromium
npm test
npm run test:admin-setup
npm run test:catalogue-preview
npm run test:v2
```
If Chromium is already installed, set `CHROME_PATH` to its executable when running browser tests. The tests use local fixture databases and fictional payment receipt images. Do not run the setup script against a live database.

## Database and staging deployment instructions

1. Confirm the existing production deployment stays unchanged. Use a separate preview Supabase project/Neon database with no live customer information. Verify Vercel Preview environment variables point ONLY to that database. Keep `ELAK_PRODUCTION_SETUP=0`.
2. For an empty isolated database, apply `schema.sql` with `npm run setup` only after verifying its database connection. For an existing isolated database already at migration 002, use the PostgreSQL SQL editor or psql to execute ONLY `migrations/003_preorder_product_sharing.sql`. It runs inside a transaction; verify after replay.
3. Confirm row counts on products, orders, accounts, staff, receipts, audit; verify original stock, prices and references and the new product slugs and order payments. Verify RLS and no Data API grants on the new table. Legacy orders are classified regular; legacy product statuses are retained, and existing historical shipping fees are not silently interpreted as approved new obligations. Review any historical orders that may represent older manually managed pre-orders separately.
4. Configure the existing settings: `DATABASE_URL` (Preview only); `SESSION_SECRET` (32+ strong random characters); `BANK_NAME`, `BANK_ACCOUNT_NAME`, `BANK_ACCOUNT_NUMBER` (use fictional values in previews); optional existing store contact variables. Production may continue using `ELAK_STORE_POSTGRES_URL` with existing verified TLS. New optional `NEXT_PUBLIC_SITE_URL` should be the actual HTTPS storefront origin for correct canonical and social metadata; Vercel deployment URL is the fallback on Vercel. No additional Supabase key or third-party service is required. Do not expose credentials or commit .env.local.
5. Review the code and run all commands above. Commit only the reviewed changes onto `codex/preorder-product-sharing-v2`, push that branch, and deploy Vercel Preview. Test availability, both checkout groups, three distinct receipt uploads, approvals/rejections, fee edits, every milestone and privacy against the isolated database. Check actual mobile screens and platform OG previews.
6. Before production, obtain explicit owner approval, make and verify a protected backup, verify the exact production database identity and row counts. In a coordinated maintenance window, run ONLY migration 003 in production. Verify data/RLS, review the PR, then merge when approved and deploy. Never enable the old one-time production setup flag for this migration.
7. If the release needs rollback, revert the Vercel deployment to the reviewed previous version while new pre-order ordering is paused. Keep the additive schema and new payment records intact. Be aware that an older application does not understand new V2 pre-orders and must not process them; use a maintenance window and reconcile any new orders prior to rollback. Do not drop tables or restore a backup over newer orders.

## Business decisions and review items

- This release distinguishes regular and pre-order fulfilment by order, not by line within one order. Mixed carts check out as separate orders; each gets its own reference and obligations.
- In Stock with zero local stock displays as Out of Stock. Setting a product to pre-order leaves its local inventory untouched, including any retained local units.
- Three months is the default, and the longest estimate in a pre-order group is shown. The estimate is not a guaranteed delivery date.
- Fee announcement is tied to the corresponding milestone, and an explicit zero is a deliberate waiver. Pending/approved amounts are locked; no automatic charging, partial payments, currency conversion or bank API is implemented. Bank confirmation remains manual.
- Pre-order cancellation is allowed only before approved product payment and not while a receipt is awaiting approval; no automated refund policy was specified in the latest brief. Legacy guest references remain bearer links, so users must keep them private.
- Existing historical orders remain regular by migration design. Do not classify historic orders as V2 without owner review.
