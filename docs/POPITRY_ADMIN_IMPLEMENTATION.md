# Popitry Admin implementation baseline

This file records verified deployment and source facts before application changes are promoted.

## Live deployment topology verified on 2026-12-14

- Mercury admin static site: `popitry-mercur-admin`, Render service `srv-dcfagvmtlv9c73cu9am0`, built from `rpuls/mercurjs-for-railway-boilerplate`, branch `master`, build `cd admin-panel && pnpm install --no-frozen-lockfile && pnpm build`, publish path `admin-panel/dist`.
- Mercury vendor static site: `popitry-mercur-vendor`, Render service `srv-dcfah0avcj2c73cj7bk0`, same external repository and branch.
- Mercury API: `popitry-mercur-api`, Render service `srv-dcfagbl6e07s73c3vs30`, built from this Popitry-owned repository, branch `master`, Docker context `backend`.
- Separate Instatic editor service exists at `https://popitry-instatic-editor.onrender.com`; it is not yet proven integrated with the Popitry storefront.
- Separate Flutter customer storefront service also exists; it is not the same codebase as the MercurJS Next.js storefront.

## Verified source and deployment findings

- Backend is Medusa 2.11.3 with MercurJS 1.5.3 modules.
- Backend `medusa-config.ts` sets `admin.disable: true`; admin UI is built and served as a separate static dashboard.
- Dashboard Vite config loads Medusa project extensions from the path in `VITE_MEDUSA_PROJECT`.
- Admin and Vendor Render static sites were updated with `VITE_MEDUSA_PROJECT=../backend`; the Admin deploy reached `live`. The first Vendor deploy also reached `live`.
- The backend already contains `GET /key-exchange`. A live check returned HTTP 200 JSON with a non-empty `pk_` publishable key. The key is public client configuration and was not copied into this document.
- The vendor panel's `launch-vendor.js` fetches the key only for `dev` and `start`; its production `build` script runs `vite build && tsup && node ./scripts/generate-types.js` without fetching the key.
- `VITE_PUBLISHABLE_API_KEY` has now been set on the Render Vendor service using the verified public key. Its latest deployment is still building; the preceding live deployment returned HTTP 404 for both `/` and `/index.html`, so the Vendor service is not yet verified usable.
- The Admin public URL returned HTTP 200 and page title `Medusa Admin`.
- Render API logs show PostgreSQL initialization and `Database is already seeded. Skipping seeding.`; no production seed was rerun. Startup also logged that Redis is absent and a fake in-memory Redis/event bus is being used, which is a production reliability warning to address later.
- Backend has PostgreSQL configuration and existing MercurJS marketplace modules: B2C core, commission, reviews, requests, optional Algolia, Resend, and optional Stripe Connect.
- The actual Admin/Vendor source repository is `rpuls/mercurjs-for-railway-boilerplate`. The connected GitHub app has read access but its write attempt returned 403; the available browser session was logged out. No source files in that external repository have been changed.

## Implementation order

1. Obtain authenticated write access to the actual Admin/Vendor source repository or move the Render services to a verified Popitry-owned source without taking the current production sites offline.
2. Fix and verify the Vendor static-site 404, then confirm the publishable key is embedded in the production bundle.
3. Verify API, database, sales channel, region, product, and vendor workflows against the live backend without seeding fake production data.
4. Add real dashboard extensions for marketplace operations and a visual editor entry point.
5. Implement storefront editor persistence and preview/publish integration; a standalone iframe preview is not a completed editor.
6. Run builds and functional smoke tests for admin, vendor, API, and storefront before production promotion.

## Safety and release rules

- Keep existing production data and services.
- Do not run destructive migrations or demo seed scripts against production.
- Do not claim the editor, vendor onboarding, or sales flow works until exercised end-to-end.
- Keep payment-provider configuration out of the initial admin/editor milestone as requested.
