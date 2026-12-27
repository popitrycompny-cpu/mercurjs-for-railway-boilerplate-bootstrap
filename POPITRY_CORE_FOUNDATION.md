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
