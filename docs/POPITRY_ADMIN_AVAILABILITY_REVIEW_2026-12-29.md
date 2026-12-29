# Popitry Admin availability: bounded cold-start recovery, not an always-on migration

**Review-only, no deployment or changed credentials/security/provider settings.** Base master `134f4226e1a27564def93ab79e6b0eb29f099b3f`.

## Observed availability constraint

A previously observed production Pages `/api/health` request returned HTTP 200 Render “Application loading” HTML; valid Mercury JSON returned after about 115 seconds. The protected editor's prior 105-second deadline could expire first. The current Pages admin still proxies `/api/*` to the Render Medusa process. Render documents that a free service sleeps after 15 minutes and wakes on the next inbound request. Thus increasing a timeout alone is not a durable uptime guarantee, and continuous keepalive would consume the free allocation. Cloudflare Workers support a subset of Node APIs; the existing Node 20 multi-stage Docker app, startup scripts, Medusa modules, Postgres and Redis are not a drop-in free Worker deployment. Cloudflare Containers currently require Workers Paid (at least $5/month plus applicable usage).

This change handles a specific **active user** connection check: only exact Render GET `/health` and `/admin/users/me` HTTP 200/503 HTML become a no-store JSON HTTP 503 with an explicit non-ready marker. The existing session GET or manually requested health read may retry that explicit marker at 30-second intervals, at most five total attempts, one 150-second bound. No retries on credentials, generic timeout/network/503, 401/403/429, malformed JSON or other routes; no background polling, no new service or paid plan. Cancellation/deadline stops future retries. Protected content opens only after the existing Medusa SDK returns a verified account; health is process liveness only. The existing login POST, callback, role gate, token storage and security policies are unchanged.

## Durable route away from Render (separate review)

The primary Popitry workspace already uses production Adminium v81 endpoints for catalogue, settings, sales, etc. However its outer `ProtectedRoute` currently requires the Medusa session. The Medusa backend's authenticated SSO endpoint reads its verified user email, signs a short-lived EdDSA assertion; Adminium verifies signature/audience/replay, active matching admin role and existing TOTP, then creates a separate scoped session. The existing Adminium direct password route includes bcrypt, rate limit, blocked IP, active admin roles and TOTP; it is **not an authorized substitute** for a Mercury bearer. The current TOTP challenge path reads attempts, updates attempts, and deletes a challenge in separate DB calls; verify one-time atomic consumption and concurrent attempts before changing the primary login boundary.

A safe migration would retain the one Popitry admin UI and:
1. Inventory each workspace action, editor, release-status and legacy Medusa route; map only exact authorized Adminium alternatives, preserving read/write resource and role checks. Keep nonmigrated Mercury tools inaccessible without their genuine Mercury session.
2. Establish an explicitly approved Adminium-first identity flow with full 2FA, session freshness, expiry/revocation, logout, role/permission enforcement on the server; never treat a cached/localStorage token alone as verified authorization. A same-origin secure server session is preferable to expanding long-lived browser token exposure. Review atomic TOTP consumption, brute-force/rate limits, CSRF, cross-account and replay isolation, credential recovery and session revocation. Do not automatically reuse credentials, inject an SSO private key in a Worker, or weaken the Mercury gate as a fallback.
3. Verify genuine settings saves/readback, catalogue/product/order/seller flows and editor/release controls with approved test identity, expired/revoked/wrong-role/2FA challenge failures and cross-origin/CSRF cases before removing the dependency. Preserve one Supabase primary commerce database; no silent duplicate DB.
4. If retaining the Docker Medusa runtime, provision actual persistent Postgres/Redis, event bus/workflow engine/locks and recovery/backup on the approved long-term infrastructure (future Oracle is user preference). Current repo production config requires durable DATABASE_URL and REDIS_URL, while historical service logs reported fake/local fallback; do not label that durable. Validate migrations and restart/replay before deployment.

Primary current references:
- [Render Free services and spin-down](https://render.com/docs/free)
- [Render deployment troubleshooting, loading page](https://render.com/docs/troubleshooting-deploys)
- [Medusa JS SDK FetchError status semantics](https://docs.medusajs.com/resources/references/js_sdk/admin/Client/methods/js_sdk.admin.Client.fetch)
- [Cloudflare Workers Node compatibility limits](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)
- [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/)

## Evidence and limits

`node --test admin-panel/tests/admin-access.test.mjs admin-panel/tests/mercury-upstream-readiness.test.mjs`: 13/13 local isolated tests, synthetic proxy HTTP responses and mock transport only. Tests cover Render 200 HTML normalization, exact retry marker, unchanged JSON responses/authorization denials and POST/other routes, generic error no-retry, cap/deadline/abort, pending at 120 seconds and genuine returned user. The built browser fixture was updated to return the explicit initial 503, delay the second verified GET until 120 seconds and assert protected UI still hidden until verified response. CI pending until proven. No live credential submission, configuration changes, deployment, actual admin writes or new resources.
