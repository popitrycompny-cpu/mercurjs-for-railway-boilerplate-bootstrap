# Popitry production foundation status — 2026-12-27

## Scope and safety

This report records a read-only production audit and the isolated code hardening proposed on branch `ops/popitry-prod-hardening-20261227`. No production database schema, records, secrets, DNS, Worker routes, Pages settings, or live deployments were changed.

## Confirmed production state

- Supabase project `popitry-production` is `ACTIVE_HEALTHY` in Frankfurt on PostgreSQL 17.
- The public schema currently contains 57 Popitry tables. All 57 were reported with RLS enabled.
- Supabase project health, performance and security issue checks returned no findings at warning severity.
- Four active Edge Functions were found: `popitry-commerce-api`, `popitry-payments-api`, `adminium-api`, and `popitry-cloud-admin-api`.
- The existing commerce/admin model is service-mediated. Do not grant broad direct table access to anon/authenticated roles as a shortcut.
- The Cloudflare Pages Admin build still has a proxy whose fallback API origin is `https://popitry-mercur-api.onrender.com`; the corresponding Render service was previously confirmed suspended. A successful static Pages deployment therefore does not prove the admin API is operational.
- The deployed `popitry-adminum` Worker is attached to a D1 database and Workers AI. It is a separate data plane from the Supabase production project.
- The deployed `popitry-adminium` Worker has its workers.dev endpoint disabled. Existing Worker names and bindings must be preserved until traffic and dependencies are mapped.
- The repository's Medusa backend is pinned to Medusa 2.11.3 and MercurJS 1.5.3. It expects PostgreSQL, Redis and S3-compatible object storage.

## Code-level risks identified

1. `backend/medusa-config.ts` previously fell back to the public example values `supersecret` for JWT and cookie secrets. If production environment variables were absent, the backend could start with predictable session-signing secrets.
2. The same backend can omit Redis configuration, which would leave the event bus/workflow engine without the configured Redis-backed production services.
3. The admin Pages proxy points at a suspended Render API origin. Do not repoint it to `adminium-api` or another Supabase function until the Medusa dashboard's required API contract has been implemented and tested.
4. The existing Supabase schema already contains commerce tables named `users`, `products`, `orders`, and `stores`. Running Medusa migrations directly against that public schema risks collisions and data damage.
5. The standalone Cloud Admin API uses Cloudflare Access and its own `cloud_admin_*` tables. The requested product direction is one operational admin (Mercury Admin); do not activate or promote another admin surface as the solution.
6. Payment functions are active but production payment readiness still requires provider credential presence, callback/webhook signature verification, idempotency, refund/ledger reconciliation and end-to-end sandbox tests. No real charge was attempted.

## Isolated hardening in this branch

- Production startup now requires explicit `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` and `COOKIE_SECRET`.
- Production JWT and cookie secrets must each be at least 32 characters.
- Development-only fallback secrets remain available outside production.
- CI path filters include the backend runtime configuration and storage code.
- CI dependency installation uses frozen lockfiles.

## Verification still required before production

- CI build and scoped TypeScript checks must pass on the pull request.
- Confirm the selected production host has persistent Redis and S3-compatible storage, and all required production environment variables are set without exposing their values.
- Test login/session creation, role hierarchy, product CRUD, stock reservations, checkout, payment callbacks, refunds, seller commissions, payouts, returns and audit logging against a non-production environment.
- Prove the API contract used by Mercury Admin before changing the Pages proxy origin.
- Prove Medusa schema isolation and migration behavior before allowing any Medusa migration to touch the existing Supabase project.
- Verify customer/seller Pages ownership and custom-domain zone access before DNS cutover.
- Keep all existing live endpoints and persistent volumes intact until a tested replacement is ready.

## n8n decision

Supabase Edge Functions are not a persistent n8n host. GitHub stores versioned workflow exports but does not provide an always-on n8n runtime. Do not claim n8n is deployed until a persistent host, database, encryption key, backup plan and health checks are in place. Where a no-card free always-on host cannot be verified, use Supabase-native event functions for the production-critical automations and keep n8n as a later optional orchestration layer rather than creating an unreliable sleeping service.
