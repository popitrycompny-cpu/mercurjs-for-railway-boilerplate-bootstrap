# Mercury hosting portability and staging gates (2026-12-28)

**Decision:** keep Cloudflare Pages and current Render backend while Oracle is a future option. No hosting move, credentials, RBAC, identity records, DNS, or production data changes in this review. Supabase remains the authoritative Commerce data source. Never substitute a new admin or migrate to a second database.

## Actual path matrix
| Current entry | Existing implementation | Portability gate |
|---|---|---|
| Pages /api/health | proxy to Render /health | actual JSON status, service and timestamp; network failures aren't authentication |
| Pages /api/auth/user/emailpass | Medusa SDK + Medusa auth | no replacement; never replay password POST automatically |
| Pages /api/admin/users/me | Medusa SDK and protected-route | actual verified Medusa identity, not merely a successful health response |
| Pages /api/admin/popitry/sso | Medusa authenticated actor -> private EdDSA SSO -> Adminium verification + existing 2FA | keep signer, verifier, actor lookup, role check, challenge and revocation unchanged |
| Pages /api/admin/popitry/sso/revoke | existing Medusa revoke bridge | prove revoked session is rejected and no broad revoke |
| Popitry center GET /api/auth/me, dashboard/stats, analytics/summary, settings, ui/theme, products, orders, stores, categories, banners, reviews, coupons, notifications, returns, disputes, finance/summary, security/stats, admin/users, admin-v2/staff, admin-v2/integrations, admin-v2/automations, media/assets, flutter-canvas | direct Adminium v80, staging v37 | checked source routes; exact role/permission and schema parity still needs authorized staging |
| Popitry center mutation calls | direct Adminium, Commerce (v59 prod, v35 stage) | real isolated test with version fences and readback; not performed |
| Storefront public catalog/settings/banner | Commerce | independent exact readback required after real staging edit |
| Native Medusa products/orders/inventory/customer/seller/profile/settings/messages/payment routes | Medusa API via Cloudflare Pages proxy | **not** equivalent to Adminium routes; no naive hostname substitution |
| Cloud-admin v6 | separate cloud-admin routes and authentication | not used, not a fallback |

The existing Adminium direct login supports bcrypt, active admin roles, rate limit, 2FA challenge, a hashed 8-hour opaque session and explicit revocation. It is **not** an equivalent substitute for the current two-step Medusa/Popitry access policy; replacing it would alter access and is outside scope. The new review-only staging probe checks exact fixed paths and independent identity/role match, not a new login, identity bridge, or production app route. No credential is included. Reviewer may supply an already-authorized staging-only token in memory through approved process; do not use production tokens on staging or vice versa.

## Evidence
Actual read-only anonymous staging GETs: health HTTP 200; /api/auth/me, /api/dashboard/stats, /api/settings, /api/products, /api/orders, /api/security/stats, /api/admin-v2/automations HTTP 401. /api/flutter-canvas timed out; unauthenticated denial not verified for that endpoint. No authenticated staging session available to this review. Tests use mock fetch and prove fixed staging URL, GET whitelist, no redirect, unknown route rejection, exact ID/role/status matching, fail-closed 401/403, malformed/network failure. No model call or session creation. This is limited evidence, not access parity or a full end-to-end migration test.

## Cold-start reliability
Render's official free plan docs describe ~1 minute startup after inactivity (https://render.com/docs/free). Previous 20s explicit health check and 30s protected session read can expire before startup; no proof that this caused a given timeout. Candidate gives the existing read calls one finite 75s budget. Credentials POST timeout/retry behavior, role gate and backend unchanged. Never background ping to defeat free quotas. Browser testing on a naturally cold staging instance still needed. If a single read resolves earlier, UI completes immediately; unavailable remains unavailable.

## Oracle future readiness (not a request to provision)
1. Keep exact Medusa/Mercur version pair, Node 20 Dockerfile, frozen pnpm lock. Existing HTTP port 10000 (or PORT) and current Pages proxy; future switch only the approved backend origin after staging.
2. Inventory configuration **names, not values**: DATABASE_URL, DATABASE_SSL, REDIS_URL, JWT_SECRET, COOKIE_SECRET, BACKEND_URL, STORE_CORS, ADMIN_CORS, VENDOR_CORS, AUTH_CORS, POPITRY_MERCURY_SSO_PRIVATE_KEY_B64, storage endpoint/bucket/region/file URL and secure access key variables. Confirm current values through existing secure owner channel only at migration. No secret export or new credential now. Preserve identity trust and don't bootstrap new admin. Verify external durable DB, queue, S3 storage and backups; do not run production using the local compose defaults or accidental second Postgres. Local compose is currently dev-only, ephemeral and contains demo credentials; do not deploy it unchanged.
3. Build exact reviewed container in isolated staging against staging-only DB/Redis/storage. Verify DB schema, durable backup/restore, restart without duplicate admin/seeding, session read, role denial, SSO + existing 2FA, logout/revocation, health, asset download, real staging editor save/readback, order/stock/finance safeguards, native routes and performance. Ensure no fixture data or production changes. No live checkout/payment.
4. Plan future DNS/origin cutover and rollback with owner approval. Capture running image digest + source SHA + current origin and verify backups before change; retain existing endpoints while validating. Restore previous origin and compatible image if actual session/SSO/health/store readback fails. Do not undo database migrations automatically; ensure backwards-compatible release. Do not enable public ingress or alter CORS/security without separate approval.
5. PR #45 is an independent unmerged UI candidate on stale base (44b1025); PR #47/#48 changed shared Popitry UI. Reconcile exact master + candidate and Commerce #296 before promotion, then repeat CI and real isolated staging end-to-end. Draft status or unit test alone is not proof.
