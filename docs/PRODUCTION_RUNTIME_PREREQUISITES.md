# MercurJS production runtime prerequisites

This service must not silently start with local storage, local event handling, or in-memory workflow locking in production.

## Supabase Storage (S3-compatible)

The existing Popitry production Supabase project is in Frankfurt (`eu-central-1`) and already has a public `product-media` bucket. MercurJS can use that bucket through Supabase Storage's S3-compatible endpoint; do not create a duplicate bucket unless a later isolation decision requires one.

Generate an S3 access key pair in the Supabase Dashboard under Storage → S3 Configuration. Supabase shows the secret only once. These credentials grant broad server-side Storage access and bypass RLS, so keep them only in the Render service environment. Never commit them or expose them to the customer/seller apps.

Set these Render environment variable names (values below are configuration guidance, not credentials):

```dotenv
S3_ENDPOINT=https://xakkmdhjsfajsgqbeqdt.storage.supabase.co/storage/v1/s3
S3_REGION=eu-central-1
S3_BUCKET=product-media
S3_FILE_URL=https://xakkmdhjsfajsgqbeqdt.supabase.co/storage/v1/object/public/product-media
S3_FORCE_PATH_STYLE=true
S3_ACL=false
S3_ACCESS_KEY_ID=<Supabase Storage S3 access key ID>
S3_SECRET_ACCESS_KEY=<Supabase Storage S3 secret access key>
```

The `product-media` bucket is public-read today. Private documents must continue using their own private buckets and signed/authorized download routes; do not store private receipts in this public bucket.

## Durable database and queue

Required production environment:

- `NODE_ENV=production`
- `DATABASE_URL`: the approved production PostgreSQL endpoint. Do not assume the current Render PostgreSQL staging database is the production database. Confirm the target before changing it.
- `REDIS_URL`: a persistent Redis/Valkey endpoint. It backs the MercurJS Redis Event Bus and Redis Workflow Engine. Do not point this at a free in-memory Key Value instance for commerce production.
- `JWT_SECRET` and `COOKIE_SECRET`: independent random values, each at least 32 characters.

The currently inspected Render Free Key Value plan does not persist data to disk; its data is lost on restart or maintenance. It is not suitable for durable production queues/locks. Do not upgrade a plan or create a paid resource without explicit owner approval.

## Release gate

Do not merge/deploy the production-mode Dockerfile until all of the following are true:

1. The production `DATABASE_URL` target is confirmed and a backup/rollback point exists.
2. `REDIS_URL` contains a working, persistent endpoint and the API logs show Redis Event Bus + Workflow Engine (no local/in-memory fallback).
3. The Supabase S3 credentials are entered in Render and a real upload/download round-trip to `product-media` succeeds.
4. JWT and cookie secrets satisfy the length checks.
5. A staging deployment passes health, seller, catalog, order, stock and webhook smoke tests.

This gate intentionally fails closed rather than presenting an ephemeral or disconnected service as production-ready.
