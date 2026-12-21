# Elak Store release tracker

Local development branch tested. Vercel preview and release review pending.

## Audit and completed work

The ZIP contained placeholder routes, a Next.js starter, Drizzle schema and health check. There was no migration, authentication workflow, working commerce flow, Git history, catalog data, documentation, lockfile or tests. A hardcoded local connection setting was removed. Import-time database initialization was replaced by a lazy pool. Drizzle handles reads and parameterized PostgreSQL queries handle transactional checkout and staff operations.

Implemented responsive catalog, search, categories, product detail, local cart, whole-naira totals, bank instructions, unique receipt, protected staff login, inventory editing, manual settlement and order tracking. Added setup, dependency lock, validation, throttling and rollback on invalid stock or price. See README for operational details.

## Verified locally

Node 24 on Windows. Production webpack build, TypeScript and ESLint passed. Final npm audit reported zero known vulnerabilities. Headless Chrome at 390 by 844 against the production build with PGlite passed schema replay and readiness, dashboard access and product creation, altered-price rollback, mobile checkout and inventory deduction, payment through delivery, and cancellation stock restoration. No live transfers or hosted services were tested.

## Remaining work in order

1. GitHub connected. The empty repository was initialized with .gitignore on main. Review the development branch before any merge.
2. Connect Vercel and provision a separate preview database. Apply schema, configure the preview environment, bootstrap staff and test real production-like PostgreSQL concurrency, expiry of sessions and per-client throttling behind Vercel.
3. Confirm store contact details, inventory, delivery charges, cancellation policy, bank details and preorder lead times. Current stock represents available units or preorder slots. No variant pricing, waitlists, automatic expiry, outbound notifications or bank API reconciliation. Use one product per variant. Review inactive reservations manually.
4. Before launch, test backup recovery, review privacy and retention, add monitoring and run staging acceptance checks. Larger catalogs will need server-side filtering and pagination. Obtain production approval before deployment.

## Preview update

Free Neon linked to Preview only. Direct photo upload and image delivery added. Local browser suite passed including stored image rendering. No real inventory provided yet. Preview checkout needs receiving details. No production release or merge.

## Redesign and reliability update — 21 December 2026

Owner selected manual Nigerian bank transfer and redesign of the storefront and staff dashboard. This follow-up keeps the established product, checkout, image upload, staff login and order-status flows. It introduces a responsive branded catalogue with search and category controls, accessible stock labels and a two-panel dashboard with database-backed order and inventory counts. Actual product photography must be supplied by the store; tests use fictional inventory and no demo records are committed.

Checkout now validates all item fields before stock allocation and supports exact idempotent retries using the existing receipt reference. Conflicting replays are rejected, price and quantity changes roll back, and expired rate-limit buckets reset atomically. Added browser-independent PGlite regression tests for replay, mismatched reference, sold-out stock and multi-item rollback; expanded Playwright layout checks for 390px and 1366px.

Linux Node 24 verification: dependency install, lint, production build, type checking, PGlite checkout regression tests, headless Chromium browser suite and npm audit. Both desktop and mobile storefront/dashboard layouts manually inspected using screenshots from the fictional test database. The browser suite verified protected staff login, product creation and photo rendering, altered-price rollback, customer checkout and receipt, fulfilment, cancellation and no horizontal overflow at the tested sizes. No live payments, production database or hosted preview authentication were tested in this update.

Release still requires review of this follow-up branch, Vercel access and preview verification, real merchant receiving details and catalog/lead-time/delivery policies. Staging must verify concurrency against managed PostgreSQL, staff authentication and independent client rate limits. Production merge and deployment require owner approval.

## Opening catalogue and business setup — 21 December 2026
Owner supplied Food Chopper (₦6,200), Kids Tricycle (₦50,000), Plate Rack 90 cm (₦65,000) and Water Bottle 950 ml (₦7,500), with four matching photos. Owner confirmed delivery included, delivery timeline to be confirmed by contacting the store, and no orders until quantities are set. Seed adds four zero-stock products without overwriting staff edits. Preview-only read-only fallback shows the actual catalog if the feature branch's database is unavailable or empty. Public business phone/address added to Contact. Receiving bank details must be configured in Vercel; they are not committed to this public repository.

Local build, lint, typecheck, catalogue seed tests and headless preview tests verified. Real hosted inventory import, bank setup and staging checkout remain pending until authenticated Vercel access; no live payments or production changes.

### Hosted preview configuration
Authenticated Vercel project settings confirmed DATABASE_URL is scoped to Preview (not Production). The three owner-supplied bank receiving values were saved as Preview-only secret environment variables, and their names/scopes were verified. The review branch is explicitly allowed to apply additive schema changes and seed the opening catalogue in that isolated preview database. Production remains excluded. A fresh preview deployment is required for the new bank settings.

## Owner-approved production catalogue release

Owner approved publishing the latest store at the public Vercel domain with all preorder quantities closed. Production-only receiving settings and a new independent session secret were saved in Vercel. The existing dedicated Supabase integration is used in Production; the Preview deployment continues using Neon. The explicit one-time production build flag invokes an additive, transactional schema and catalogue setup, limits database API access, and refuses to open existing active inventory. Staff account provisioning and full production checkout acceptance remain outstanding; no customer payments or reservations are enabled.

## Production catalogue and owner activation

The approved production release is live at the public domain. Verified all four catalogue photos and prices, disabled preorder buttons, and a healthy production database. The original certificate error was resolved with the CA certificate supplied by the Supabase project, without disabling certificate verification. Initial production setup is disabled for future deployments.

Owner confirmed all preorder quantities remain zero and requested a production administrator account with their chosen email. Added a production-only, expiring, one-time activation flow: the owner supplies the issued activation code and chooses a private password. Only the token digest and expiry are configured in Vercel, not committed. Creation is serialized against the staff table and the setup route closes when any administrator exists. Tested wrong codes, mismatched email/password, successful dashboard access, usual staff sign-in, and closed stock in an isolated local database. Owner activation must be completed on the live site before opening orders.
