# Popitry Core — Supabase migration workflow

This directory is the version-controlled migration source for the single Popitry Core PostgreSQL database.

## Environment separation

Use separate Supabase projects for staging and production. Never use the production project for migration tests. The backend's `DATABASE_URL` and the Supabase CLI linked project must point to the same database; otherwise the provider configuration and Medusa payment-session tables will be split across databases.

## Safe remote workflow

1. Confirm the target Supabase project reference with the project owner.
2. Link the CLI to the staging project.
3. Review `supabase migration list --linked` and confirm the remote migration history.
4. Run `supabase db push --dry-run` and review every SQL statement.
5. Apply to staging only, then run database security, integrity, payment, and checkout tests.
6. Back up production and rehearse restore before applying the same reviewed migration to production.

Do not edit an already-applied migration. Add a new forward migration for every subsequent schema change.

## Current payment migration

`20261227100000_popitry_payment_provider_configs.sql` creates:
- Encrypted provider configuration records.
- Append-only provider configuration audit records.
- Idempotent, server-verified provider webhook event records.

The payment adapters also read Medusa's `public.payment_session` table. Therefore this migration must not be applied to a Supabase project that does not yet contain the Medusa schema.

## Audit blocker (2026-12-27)

- The production Supabase project inspected during the audit did not contain `public.payment_session`.
- The staging Supabase database connection timed out.
- No migration was applied to either project.

Restore staging and complete the Medusa-to-Supabase database consolidation before using this migration.
