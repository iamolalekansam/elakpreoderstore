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
