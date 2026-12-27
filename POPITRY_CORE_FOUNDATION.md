# Popitry Core — Mercury Admin foundation

## Single control plane

MercurJS Admin is the only Popitry administration interface in this architecture. The old Adminium SSO bridge and Adminium API dependency have been removed from the Mercury control page and its SSO routes.

The native Mercury Admin session authenticates requests to the Popitry custom admin APIs. The browser never receives a database password, Supabase service-role key, payment API secret, merchant key, or encryption key.

## Source-of-truth plan

- GitHub repository: this MercurJS application and its backend/admin extensions.
- Supabase PostgreSQL: canonical commerce database for Popitry and MercurJS.
- Mercury Admin: operator interface for commerce operations and provider configuration.
- n8n: later orchestration layer only; it must not own payment, order, inventory, commission, or settlement state.

The Render services were inspected read-only. The Mercury API and Admin services are configured to deploy from this repository's `master` branch. The Admin static site is currently suspended. No Render settings or deployments were changed in this foundation branch.

## Verified current database state (2026-12-27)

The production Supabase project currently contains the legacy Popitry schema, not the Medusa/MercurJS commerce schema:

- Legacy tables present: `products`, `orders`, `users`, `stores`.
- Medusa tables absent: `product`, `order`, `customer`, `seller`, `store`, `product_variant`, and related inventory/payment entities.
- The production legacy dataset currently has 6 users, 34 products, 30 categories, 7 stores, 3 orders and 14 reviews. Payment transaction/event/refund tables are empty.
- The new provider registry and migration-state tables are not yet applied to production.

This means the MercuryJS backend cannot yet be treated as the live commerce source of truth. Its admin overview queries Medusa entities; pointing it at the existing Supabase project without running the Medusa schema migrations and importing legacy records would result in empty or incomplete commerce views.

The health endpoint now reports the Medusa schema, legacy schema, migration marker, encryption-key and payment-settings readiness separately. It must report `readyForMercuryCore=false` while the Medusa core tables are missing or the legacy-to-Medusa migration is not verified.

## Legacy-to-Medusa data migration

The one-time import is not implemented or run yet. It must be a separate, restartable and auditable process, not a blind SQL rename or a direct production migration. The current source schema can be inventoried safely with [`supabase/diagnostics/popitry-legacy-inventory.sql`](supabase/diagnostics/popitry-legacy-inventory.sql); it returns only metadata and aggregates, never raw customer or credential values.

Required mapping work:

- `users` and seller owners → Medusa customer/admin/seller identities with preserved source IDs and ownership links. Current roles are 3 customers, 2 sellers and 1 super-admin; all 7 stores have valid owners.
- The 6 legacy `users.password_hash` values are bcrypt. Medusa's default `emailpass` provider uses scrypt, so these hashes must NOT be copied directly. Choose either a reviewed one-time bcrypt compatibility provider that rehashes after successful login, or a forced password-reset flow before cutover. The default Medusa provider's scrypt behavior is documented at [Medusa Emailpass documentation](https://docs.medusajs.com/resources/commerce-modules/auth/auth-providers/emailpass).
- `stores` → MercurJS seller/store records and seller profile/KYC metadata.
- `products`, variants, categories, brands and media → Medusa products, options, variants, categories, inventory and media references. Current source has 34 active products, 13 variants and 30 categories; all 34 products have valid store and seller references.
- `orders` and `order_items` → Medusa orders, line items, payment/fulfillment state and seller allocation. Current source has 3 orders and 4 line items (2 paid/delivered, 1 processing/pending); all order-item product/store references are valid.
- `reviews`, coupons, returns, shipping, and support records → supported Medusa modules or explicit Popitry custom modules. Current source has 14 reviews with no orphaned product/user references. Payment transactions/events/refunds, ledger entries, wallets, wallet transactions and payout requests currently have zero rows; preserve the commission values already stored on order items.
- `ledger_entries`, commission and payout data → a dedicated seller ledger/settlement module with immutable source references.

The server-only `popitry_core_migration_state` table tracks the migration key `legacy-popitry-to-medusa-v1`, row counts, checksums, status and verification time. Only set `status='verified'` after source/target row counts, stable IDs, order totals, tax/discount/shipping amounts, stock quantities, commission totals and seller ledger balances reconcile. The marker is a gate, not proof by itself.

No legacy table may be dropped or overwritten during the import. Keep the source schema read-only and available for rollback until the new Mercury APIs pass customer, seller, payment, refund, inventory, commission and settlement end-to-end tests. Staging must be reachable before any schema or data migration is applied.

## Legacy admin retirement evidence

The old Adminium/Cloud Admin records were checked without reading token or secret values:

- Adminium API sessions: 65 total, 0 currently active.
- Adminium bootstrap tokens: 7 total, 0 currently usable.
- Adminium integrations: 2 records, 0 enabled and 0 with encrypted secret material.
- Cloud Admin: 0 users, 0 active sessions and 0 currently usable bootstrap tokens.

The Supabase Edge Functions `adminium-api` and `popitry-cloud-admin-api` are still deployed. Keep them untouched until Mercury Admin login, role checks, recovery and audit logging are verified. Then retire them in a separate, reversible cutover: revoke legacy sessions/tokens, disable the old functions, and retain audit records. The database counts show no active legacy sessions or configured integration secrets that need to be migrated first.


## Payment-provider settings

The new authenticated endpoints are:

- `GET /admin/popitry/payment-providers`
- `POST /admin/popitry/payment-providers`
- `POST /admin/popitry/payment-providers/test`
- `GET /admin/popitry/overview`
- `GET /admin/popitry/health`

The provider registry supports iyzico, PayTR, and Stripe Connect settings. Secrets are encrypted with AES-256-GCM before being written to `public.popitry_payment_provider_configs`. The UI only receives a `hasSecret` boolean, never the stored ciphertext, IV, or plaintext credentials.

The API refuses to enable a provider until the current mode and current credentials have passed the connection test. Changing credentials or switching test/live mode invalidates the previous test and disables the provider until it is tested again.

The test operation:
- iyzico: requests a 1.00 TRY Checkout Form session using the configured test/live credentials.
- PayTR: requests a 1.00 TRY iFrame token using the configured test/live credentials and the actual request IP.
- Stripe Connect: verifies the API key with the read-only Stripe balance endpoint and validates the webhook secret format.

A successful connection test is not a completed test payment. The admin UI clearly states this distinction. A real sandbox payment and signed webhook test are still required before declaring the payment flow production-ready.

## Required production environment

- `DATABASE_URL`: must point to the canonical Supabase PostgreSQL database using a persistent connection or Supabase session pooler. Do not use the transaction pooler for this long-running Medusa service.
- `POPITRY_SUPABASE_PROJECT_REF`: expected Supabase project reference. Production must use `xakkmdhjsfajsgqbeqdt`; staging must use `nzgghluxbfxcvzbfwjfk`. Hosted startup fails if the database URL does not match this project reference.
- `DATABASE_SSL_REJECT_UNAUTHORIZED=true`: Supabase connections must verify TLS certificates. Do not disable TLS or certificate verification for the canonical Supabase database; provide a CA certificate if the runtime requires one.
- `JWT_SECRET` and `COOKIE_SECRET`: independent, random secrets of at least 32 characters. Hosted/production startup now fails closed on missing, demo, weak, or identical values; local development retains the documented defaults.
- `POPITRY_INTEGRATION_ENCRYPTION_KEY`: a unique base64-encoded 32-byte key, generated and stored only in the Mercury API's server-side environment.
- `BACKEND_URL`: public HTTPS base URL of the Mercury API.
- `POPITRY_PAYMENT_TEST_CALLBACK_URL`: public HTTPS callback URL for iyzico test sessions.

Never commit real values to GitHub. Rotate the encryption key only with an explicit re-encryption migration; changing it without re-encrypting stored credentials makes those credentials unreadable.

## Deployment and verification gates

This branch is not a production deployment. Before merging or deploying:

1. Confirm Mercury API's `DATABASE_URL` is the Popitry production Supabase database, not a separate legacy database.
2. Apply the SQL migration to staging first and verify RLS, grants, and table constraints.
3. Run backend type checks, unit tests, and the production build.
4. Verify the native Mercury admin session can read/write provider settings and that secret values never appear in API responses or logs.
5. Run iyzico and PayTR sandbox checkout + signed callback tests; run Stripe webhook signature tests.
6. Verify order creation, payment state transitions, refunds, commission ledger, seller allocation, and payout eligibility with real test data.
7. Only then schedule the production database migration and cutover. Keep the existing live services and rollback path intact until the new path passes end-to-end tests.

Do not introduce Adminium. Do not deploy Cloudflare, customer storefront, or seller frontend changes as part of this backend foundation work.
