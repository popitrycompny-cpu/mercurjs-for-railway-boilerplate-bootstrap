# Popitry Admin implementation baseline

This file records verified deployment and source facts before application changes are promoted.

## Live deployment topology verified on 2026-12-14

- Mercury admin static site: `popitry-mercur-admin`, Render service `srv-dcfagvmtlv9c73cu9am0`, built from `rpuls/mercurjs-for-railway-boilerplate`, branch `master`, build `cd admin-panel && pnpm install --no-frozen-lockfile && pnpm build`, publish path `admin-panel/dist`.
- Mercury vendor static site: `popitry-mercur-vendor`, Render service `srv-dcfah0avcj2c73cj7bk0`, same external repository and branch, build `cd vendor-panel && pnpm install --no-frozen-lockfile && pnpm build`, publish path `vendor-panel/dist`.
- Mercury API: `popitry-mercur-api`, Render service `srv-dcfagbl6e07s73c3vs30`, built from this Popitry-owned repository, branch `master`, Docker context `backend`, Dockerfile `backend/Dockerfile`, Frankfurt region, free plan.
- Separate Instatic editor service exists at `https://popitry-instatic-editor.onrender.com`; it is not yet proven integrated with the Popitry storefront.
- The real customer storefront is `https://popitry-web-live.vercel.app/`; it is a separate Flutter customer app, not the MercurJS storefront.

## Latest public smoke checks (2026-12-14)

- API health endpoint `https://popitry-mercur-api.onrender.com/health`: HTTP 200, body `OK`.
- Admin `https://popitry-mercur-admin.onrender.com/`: HTTP 200, Medusa Admin sign-in page is visible. This verifies the static site and login shell only, not authenticated admin operations or custom marketplace modules.
- Vendor `https://popitry-mercur-vendor.onrender.com/`: HTTP 404, body `Not Found`. The root route is not usable.
- Render API app logs show the Medusa server ready on port 10000. The earlier 503 report is superseded by the latest successful health check.

## Verified source and deployment findings

- Backend is Medusa 2.11.3 with MercurJS 1.5.3 modules.
- Backend `medusa-config.ts` sets `admin.disable: true`; admin UI is built and served as a separate static dashboard.
- Dashboard Vite config loads Medusa project extensions from the path in `VITE_MEDUSA_PROJECT`.
- Admin and Vendor Render static sites have `VITE_MEDUSA_PROJECT=../backend`; Admin deployment is live. Vendor deployment is also marked live but serves 404.
- The backend already contains `GET /key-exchange`. A live check returned HTTP 200 JSON with a non-empty `pk_` publishable key. The key was configured on the Vendor service and is not copied into this document.
- The vendor panel's production build previously ran `vite build && tsup && node ./scripts/generate-types.js`. Since `tsup.config.cjs` has `clean: true`, tsup erased Vite's `dist/index.html` after Vite created it.
- The Popitry-owned development branch `work/popitry-admin-foundation` now contains the corrected Vendor script order `tsup && vite build && node ./scripts/generate-types.js` (commit `628de1b3feb6e9667f6079d4448f4598932b977d`). This fix is not deployed to the existing Vendor service because that service still builds from the external `rpuls/mercurjs-for-railway-boilerplate` repository.
- Render service inspection confirms Admin and Vendor still build from `https://github.com/rpuls/mercurjs-for-railway-boilerplate`, branch `master`; API builds from this Popitry-owned repository, branch `master`.
- The connected GitHub app has read access to the external Admin/Vendor source repository but prior write access attempt returned 403. The connected browser session is not authenticated to Render. No production service settings were changed during the latest check.
- Render API logs show PostgreSQL initialization and `Database is already seeded. Skipping seeding.`; no production seed was rerun. Startup logs still report that Redis is absent and a fake in-memory Redis/event bus and in-memory locking are used. This is a production reliability warning to address.
- Backend has PostgreSQL configuration and existing MercurJS marketplace modules: B2C core, commission, reviews, requests, optional Algolia, Resend, and optional Stripe Connect.
- No real custom Admin marketplace widgets, seller onboarding UI, storefront visual editor, or verified end-to-end sales workflow have been delivered yet.

## Implementation order

1. Obtain authenticated Render access or write access to the actual Admin/Vendor source repository, or safely migrate the existing static services to the verified Popitry-owned source without taking current production sites offline.
2. Fix and verify the Vendor static-site 404, then confirm the publishable key is embedded in the production bundle.
3. Verify API, database, sales channel, region, product, and vendor workflows against the live backend without seeding fake production data.
4. Add real dashboard extensions for marketplace operations: sellers, products, orders, commissions, customer requests, reviews, and access roles.
5. Implement seller registration, store profile, product upload, inventory and order workflows against the live API.
6. Implement storefront editor persistence and preview/publish integration for the actual Popitry Flutter site; a standalone iframe preview is not a completed editor.
7. Resolve production infrastructure warnings (Redis/event bus/locking and persistent object storage) and validate secrets/CORS.
8. Run builds and functional smoke tests for admin, vendor, API, and storefront before production promotion.

## Safety and release rules

- Keep existing production data and services.
- Do not run destructive migrations or demo seed scripts against production.
- Do not claim the editor, vendor onboarding, or sales flow works until exercised end-to-end.
- Keep payment-provider configuration out of the initial admin/editor milestone as requested.
