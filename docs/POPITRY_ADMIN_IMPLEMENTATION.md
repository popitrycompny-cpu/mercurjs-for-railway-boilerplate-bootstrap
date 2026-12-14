# Popitry Admin implementation baseline

This file records verified deployment and source facts before application changes are promoted.

## Live deployment topology verified on 2026-12-14

- Mercury admin static site: `popitry-mercur-admin`, Render service `srv-dcfagvmtlv9c73cu9am0`, currently built from `rpuls/mercurjs-for-railway-boilerplate`, branch `master`, root `/`, build `cd admin-panel && pnpm install --no-frozen-lockfile && pnpm build`, publish path `admin-panel/dist`.
- Mercury vendor static site: `popitry-mercur-vendor`, Render service `srv-dcfah0avcj2c73cj7bk0`, same external repository and branch.
- Mercury API: `popitry-mercur-api`, Render service `srv-dcfagbl6e07s73c3vs30`, built from this Popitry-owned repository, branch `master`, Docker context `backend`.
- Separate Instatic editor service exists at `https://popitry-instatic-editor.onrender.com`; it is not yet proven integrated with the Popitry storefront.
- Separate Flutter customer storefront service also exists; it is not the same codebase as the MercurJS Next.js storefront.

## Verified source findings

- Backend is Medusa 2.11.3 with MercurJS 1.5.3 modules.
- Backend `medusa-config.ts` sets `admin.disable: true`; admin UI is built and served as a separate static dashboard.
- Dashboard Vite config loads Medusa project extensions from the path in `VITE_MEDUSA_PROJECT`.
- Both Render static sites were updated on 2026-12-14 with `VITE_MEDUSA_PROJECT=../backend`; both resulting deployments reached Render status `live`.
- The backend already contains `GET /key-exchange`, which returns a publishable API key and never needs to return a secret credential. Earlier assumptions that this route was absent were incorrect.
- The vendor panel's `launch-vendor.js` fetches the key only for `dev` and `start`; its production `build` script runs `vite build && tsup && node ./scripts/generate-types.js` without fetching the key. The Render vendor environment-variable list currently contains only `NEXT_PUBLIC_MEDUSA_BACKEND_URL` and `VITE_MEDUSA_STOREFRONT_URL`; `VITE_PUBLISHABLE_API_KEY` is not configured.
- The admin static-site environment-variable list currently contains `VITE_MEDUSA_BACKEND_URL` and `VITE_MEDUSA_STOREFRONT_URL`.
- Backend has PostgreSQL configuration and existing MercurJS marketplace modules: B2C core, commission, reviews, requests, optional Algolia, Resend, and optional Stripe Connect.

## Implementation order

1. Obtain write access to the actual admin/vendor source repository or move the Render services to a verified Popitry-owned source without taking the current production sites offline.
2. Make the vendor production build consume the existing public `/key-exchange` route deterministically; expose only the publishable key to browser clients, never database URLs, admin tokens, or provider secrets.
3. Verify API, database, sales channel, region, product, and vendor workflows against the live backend without seeding fake production data.
4. Add real dashboard extensions for marketplace operations and a visual editor entry point.
5. Implement storefront editor persistence and preview/publish integration; a standalone iframe preview is not a completed editor.
6. Run builds and functional smoke tests for admin, vendor, API, and storefront before production promotion.

## Safety and release rules

- Keep existing production data and services.
- Do not run destructive migrations or demo seed scripts against production.
- Do not claim the editor, vendor onboarding, or sales flow works until exercised end-to-end.
- Keep payment-provider configuration out of the initial admin/editor milestone as requested.
