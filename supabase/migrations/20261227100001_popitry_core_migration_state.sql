-- Tracks the one-time legacy Popitry -> MercurJS/Medusa data migration.
-- No customer, product, order or payment data is changed by this table.
-- Mark status='verified' only after source/target counts, IDs and money totals reconcile.

create table if not exists public.popitry_core_migration_state (
  migration_key text primary key,
  status text not null default 'not_started'
    check (status in ('not_started', 'running', 'verified', 'failed')),
  source_schema text not null default 'public',
  target_schema text not null default 'public',
  source_counts jsonb not null default '{}'::jsonb,
  target_counts jsonb not null default '{}'::jsonb,
  source_checksums jsonb not null default '{}'::jsonb,
  target_checksums jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  verified_at timestamptz,
  last_error text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.popitry_core_migration_state enable row level security;
revoke all on table public.popitry_core_migration_state from anon, authenticated;
grant all on table public.popitry_core_migration_state to service_role;
