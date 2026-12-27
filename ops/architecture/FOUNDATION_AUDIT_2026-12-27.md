# Popitry unified foundation audit — 2026-12-27

## Purpose
This branch records the verified starting point for consolidating Popitry around one commerce platform, the existing Supabase production project, Cloudflare delivery, and n8n-controlled operations. It is an audit/plan branch only; it is not connected to a production deployment.

## Verified source and runtime facts

### GitHub
- Primary current multi-vendor codebase inspected: `popitrycompny-cpu/mercurjs-for-railway-boilerplate-bootstrap`.
- Current working source branch observed in Cloudflare preview metadata: `popitry/popitry-core-mercury-20261227`.
- This repository contains four separate apps: Medusa/MercurJS backend, React/Vite admin panel, vendor panel, and Next.js storefront.
- Backend pins Medusa 2.11.3 and MercurJS 1.5.3. Do not independently bump this package family.
- Backend expects PostgreSQL through `DATABASE_URL`, Redis through `REDIS_URL`, and object storage through the S3-compatible provider. Payment integrations include Popitry-specific iyzico and PayTR providers; Stripe Connect is conditional on real credentials.
- No secrets or credentials are to be committed to this repository.

### Supabase
- Existing production project: `popitry-production`, ref `xakkmdhjsfajsgqbeqdt`, region `eu-central-1`, PostgreSQL 17, status `ACTIVE_HEALTHY`.
- The production project already contains 57 public tables and four active Edge Functions:
  - `popitry-commerce-api` v54
  - `adminium-api` v79
  - `popitry-cloud-admin-api` v6
  - `popitry-payments-api` v5
- All 57 public tables have RLS enabled. The current public policies expose only limited active catalog/status reads. Public and authenticated roles do not have direct SELECT/INSERT privileges on the commerce tables in the inspected grant check. This appears to be an intentional server-mediated model, not a reason to add broad policies.
- The production migration history extends through 2026-12-27 and includes recent access-control/payment hardening migrations.
- Do not create a second production project, drop/rename existing tables, copy demo data into production, or weaken RLS. First map the existing Edge Function contracts and migration history.

### Cloudflare
- Connected account: Popitry account.
- The account currently lists one Pages project: `popitry-mercur-admin`.
- Its production branch is `master`, source repo is this MercurJS bootstrap repository, root directory `/admin-panel`, build output `dist`.
- Its configured API origin is `https://popitry-mercur-api.onrender.com`; this is a live dependency that must be reconciled before any cutover.
- The Pages project has only a `pages.dev` hostname in the account listing. The connected Cloudflare account currently returns no DNS zones, so a custom Popitry domain cannot be attached until the domain/zone is added to this account.
- The account lists existing Worker scripts including `popitry-adminium`, `popitry-adminium-free`, `popitry-adminum`, `popitry-api-edge`, `popitry-cloud-admin`, `popitry-customer-access`, `popitry-market`, `popitry-puppetry`, and `popitry-spree`. Do not delete or overwrite any of them until their traffic, bindings, routes and callers are mapped.
- Customer and seller URLs are configured as Pages hostnames in the admin build, but corresponding Pages projects were not returned by the current account listing. Verify account ownership and routing before assuming they are under this account.

### Railway
- The existing Railway Popitry project is currently on a staging environment. Its Postgres service has a persistent volume; the API, admin and KernelCMS services show failed latest deployments in the inspected environment.
- A separate Popitry Control Center Railway project has a service whose latest deployment also shows failed.
- Preserve all volumes and services during audit. Do not delete or suspend them until traffic and data dependencies are proven absent.

## Architecture decision to validate
Target direction requested by the owner:
- Cloudflare: public edge, DNS/CDN/security, customer/admin/seller static delivery and suitable Workers.
- Supabase: the existing production PostgreSQL and existing Edge Functions remain the canonical commerce data/API foundation.
- GitHub: source of truth, reviewed feature branches, CI checks, migrations and versioned n8n workflow exports.
- n8n: orchestration and automation control plane. It is not a replacement for PostgreSQL, Medusa business logic, or a continuously running application host.

Important compatibility issue:
- The MercurJS/Medusa backend currently expects its own PostgreSQL schema and Redis runtime, while the existing Supabase production project already has a distinct 57-table Popitry schema and active Edge Functions.
- Do not point Medusa at the existing Supabase database or merge schemas until a schema-isolation proof, extension/role/connection compatibility check, backup, migration plan and data reconciliation are complete. A single Supabase project may be possible with a dedicated schema/role, but this must be verified against Medusa 2.11.3 and Supabase connection modes first.
- n8n itself cannot run inside Supabase Edge Functions or GitHub. A persistent Node.js/container/VM runtime is required. GitHub can version-control workflow JSON; Supabase can optionally hold isolated n8n Postgres state only after a separate design review.

## Non-destructive next steps
1. Inventory current Cloudflare Worker routes, bindings, Pages build settings and production deployments without exposing secret values.
2. Inventory Supabase Edge Function source, RLS policies/grants, RPC signatures and recent migrations.
3. Inventory all four MercurJS apps, env var names (never values), routes, tests and build commands.
4. Identify which backend currently owns orders/products/users and reconcile the two data models.
5. Prove whether Medusa can safely use a dedicated schema in the existing Supabase project; otherwise present a single-database alternative without cutting traffic.
6. Prepare n8n host decision. Do not promise always-on free hosting until a persistent host and storage are verified.
7. Build and test in feature branches; keep existing production endpoints and Railway volumes intact until full acceptance.


### Render and active-service cross-check
- The Render workspace contains 21 Popitry/Mercur-related services.
- The service `popitry-mercur-api` is suspended, even though the current Cloudflare Pages production environment points its `MEDUSA_BACKEND_ORIGIN` at `https://popitry-mercur-api.onrender.com`.
- The associated Mercur storefront/vendor/admin Render services and several legacy Popitry services are also suspended.
- `popitry-production-mongo` and `popitry-kernelcms` are suspended. Do not assume their data or runtime is available.
- This is a concrete dependency mismatch: a successful Cloudflare Pages deployment does not prove that the configured backend is available. Verify the actual API path before accepting the admin as operational.
- No n8n runtime/service was found in the inspected Cloudflare Pages/Workers, Render service inventory, or Railway Popitry environments. The GitHub workflow registry is prepared, but n8n has not been deployed or activated.

## Immediate blockers before any traffic cutover
1. Reconcile the Cloudflare Admin Pages API origin with the currently active Supabase Edge Function / intended MercurJS backend. Do not point the Medusa dashboard at a Supabase endpoint until its required Medusa API contract is implemented or an adapter is verified.
2. Confirm which of the two commerce models is authoritative: the existing Supabase-backed Popitry commerce API or the MercurJS/Medusa backend. Avoid dual writes and competing order/product records.
3. Verify customer and seller host ownership: the Cloudflare account listing currently exposes only the admin Pages project, while the configured customer/seller Pages hostnames are not listed there.
4. Restore or replace only the required backend service after data/secret/config verification; do not resume every legacy service indiscriminately.


## Database unification finding
- The current Supabase project already owns public tables named `users`, `products`, `orders`, `stores`, and other commerce entities.
- The MercurJS backend uses Medusa 2.11.3 and runs its own migrations against PostgreSQL. Medusa v2 custom-schema isolation has unresolved reports where module migrations can still land in `public`; do not rely on a `databaseSchema` setting alone for production isolation.
- Therefore, simply changing the MercurJS `DATABASE_URL` to the existing Supabase project is unsafe and may collide with Popitry's existing schema.
- Preferred direction while honoring the requested Supabase source of truth: keep the existing Supabase tables/Edge Functions canonical and build/verify a Medusa-compatible API adapter for the existing Mercury Admin UI, rather than allowing Medusa migrations to mutate the production schema. If that adapter is infeasible, stop and present the trade-off before introducing another database.
- For a long-running backend that connects to Supabase Postgres, use the project's connection string from the Supabase Connect dialog. Supabase recommends direct connections for persistent IPv6-capable hosts, or shared pooler session mode for IPv4-only hosts; do not use transaction mode for Medusa migrations or long-lived ORM sessions.
