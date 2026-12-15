# Popitry Mercury integration status

Updated: 15 December 2026

## Canonical Mercury services

- Admin: https://popitry-mercur-admin.onrender.com
- Medusa/Mercur API: https://popitry-mercur-api.onrender.com
- Seller portal: https://popitry-mercur-vendor.onrender.com
- Current Popitry customer application: https://popitry-web-live.vercel.app

The Admin and seller portal are configured to use the Popitry Mercur API. The Admin dashboard exposes the existing customer website and the Mercury seller portal as direct links.

## Customer-site integration boundary

The current Popitry customer application is a Flutter application compiled against the legacy Popitry API. Its existing build configuration points to the legacy Mongo-backed API. It does not speak the Medusa/Mercur REST contract. Changing only its API base URL would break login, catalog, cart, checkout, seller and order workflows.

Do not change that Flutter application's API URL or replace its live domain until a compatibility adapter or a complete customer-client migration has passed end-to-end tests. The mercur-original-store Render service is not the Popitry fork and must not be treated as the Popitry storefront.

The Mercur repository already contains a Next.js marketplace storefront, but a Popitry storefront deployment still needs a validated public publishable key, Türkiye region, seller shipping setup, persistent media storage, and customer journey testing before it can replace the live Flutter application.

## Runtime items found during the audit

- The API logs show the bootstrap CLI repeatedly trying to create an admin that already exists. Startup is now opt-in via BOOTSTRAP_ADMIN_ON_START=true; leave it unset for normal restarts.
- The API has no REDIS_URL configured and logs that it is falling back to an in-memory event bus/locking implementation. A free Redis resource exists in the Render workspace, but its connection value has not been retrieved or configured.
- The online Stripe Connect provider is registered only when both STRIPE_SECRET_API_KEY and STRIPE_WEBHOOK_SECRET are configured. Those keys are not currently configured on the API service, so card collection and seller payouts are not active.
- The API currently lacks the S3-compatible storage environment variables. Verify durable media storage before accepting seller uploads at scale.
- The backend's example seed files contain demo products, non-Turkish regions/currencies and example shipping prices. Do not run them against production or copy demo records into the live catalog.

## Safe activation sequence

1. Confirm the production database and actual customer/seller data to be migrated.
2. Add and validate a Türkiye region (TRY), real tax rules, seller shipping/fulfillment options and stock locations. Do not invent tax or shipping rates.
3. Connect persistent object storage and Redis.
4. Configure the payment provider and signed webhook secrets; test refunds, chargebacks and seller payout reconciliation.
5. Build and test the Mercur storefront against the same API, then migrate the Flutter customer client through a compatibility adapter or a tested full-client cutover.
6. Only after end-to-end acceptance should the live Popitry customer domain be switched.
