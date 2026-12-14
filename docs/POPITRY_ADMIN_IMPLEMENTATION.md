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
- Dashboard uses Medusa's virtual extension modules for routes, menu items, widgets, displays, and forms.
- Dashboard Vite config only loads a Medusa project for extension discovery when `VITE_MEDUSA_PROJECT` is set.
- Render's current admin and vendor static-site environment-variable name lists do not include `VITE_PUBLISHABLE_API_KEY` / `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` or `VITE_MEDUSA_PROJECT`.
- Backend contains `ensure-publishable-key` startup script, but this alone does not prove that the correct key is linked to both frontends.
- Backend has PostgreSQL configuration and existing MercurJS marketplace modules: B2C core, commission, reviews, requests, optional Algolia, Resend, and optional Stripe Connect.

## Implementation order

1. Align the actual deployed admin/vendor source with the Popitry-owned repository; do not change the live Render service source until the target repository and build are verified.
2. Make the publishable-key flow deterministic and expose only the public publishable key to browser clients; never expose database URLs, admin tokens, or provider secrets.
3. Verify API, database, sales channel, region, product, and vendor workflows against the live backend without seeding fake production data.
4. Add real dashboard extensions for marketplace operations and a visual editor entry point.
5. Implement storefront editor persistence and preview/publish integration; a standalone iframe preview is not a completed editor.
6. Run builds and functional smoke tests for admin, vendor, API, and storefront before production promotion.

## Safety and release rules

- Keep existing production data and services.
- Do not run destructive migrations or demo seed scripts against production.
- Do not claim the editor, vendor onboarding, or sales flow works until exercised end-to-end.
- Keep payment-provider configuration out of the initial admin/editor milestone as requested.
