-- Popitry payment-provider settings.
-- Secrets are AES-256-GCM encrypted by the Mercury API before they reach this table.
-- No browser-facing Supabase role receives access to these records.

create table if not exists public.popitry_payment_provider_configs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  enabled boolean not null default false,
  mode text not null default 'test',
  base_url text,
  credentials_ciphertext text,
  credentials_iv text,
  credentials_key_version smallint not null default 1,
  public_config jsonb not null default '{}'::jsonb,
  last_test_status text,
  last_test_message text,
  last_tested_at timestamptz,
  created_by text,
  updated_by text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint popitry_payment_provider_configs_provider_check
    check (provider in ('iyzico', 'paytr', 'stripe-connect')),
  constraint popitry_payment_provider_configs_mode_check
    check (mode in ('test', 'live')),
  constraint popitry_payment_provider_configs_test_status_check
    check (last_test_status is null or last_test_status in ('not_tested', 'format_valid', 'sandbox_ready', 'connection_verified', 'test_payment_verified', 'webhook_verified', 'failed'))
);

create unique index if not exists popitry_payment_provider_configs_provider_uidx
  on public.popitry_payment_provider_configs(provider);

create index if not exists popitry_payment_provider_configs_enabled_idx
  on public.popitry_payment_provider_configs(enabled)
  where enabled = true;

create table if not exists public.popitry_payment_provider_audit (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  actor_id text not null,
  action text not null,
  mode text,
  enabled boolean,
  credential_changed boolean not null default false,
  request_id text,
  created_at timestamptz not null default now(),
  constraint popitry_payment_provider_audit_provider_check
    check (provider in ('iyzico', 'paytr', 'stripe-connect')),
  constraint popitry_payment_provider_audit_action_check
    check (action in ('created', 'updated', 'enabled', 'disabled', 'test_started', 'test_succeeded', 'test_failed', 'credentials_rotated'))
);

create index if not exists popitry_payment_provider_audit_provider_created_idx
  on public.popitry_payment_provider_audit(provider, created_at desc);

alter table public.popitry_payment_provider_configs enable row level security;
alter table public.popitry_payment_provider_audit enable row level security;

revoke all on public.popitry_payment_provider_configs from anon, authenticated;
revoke all on public.popitry_payment_provider_audit from anon, authenticated;

-- Only the trusted backend database role can read/write payment credentials.
grant all on public.popitry_payment_provider_configs to postgres, service_role;
grant all on public.popitry_payment_provider_audit to postgres, service_role;

-- Correlates low-value provider test checkouts and makes callback handling idempotent.
create table if not exists public.popitry_payment_provider_tests (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_reference text not null,
  mode text not null,
  amount_minor bigint not null default 100,
  currency text not null default 'TRY',
  status text not null default 'created',
  provider_token_hash text,
  provider_payment_id text,
  failure_code text,
  failure_message text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint popitry_payment_provider_tests_provider_check
    check (provider in ('iyzico', 'paytr')),
  constraint popitry_payment_provider_tests_mode_check
    check (mode in ('test', 'live')),
  constraint popitry_payment_provider_tests_status_check
    check (status in ('created', 'pending', 'test_payment_verified', 'failed', 'expired'))
);

create unique index if not exists popitry_payment_provider_tests_reference_uidx
  on public.popitry_payment_provider_tests(provider, provider_reference);

create index if not exists popitry_payment_provider_tests_status_created_idx
  on public.popitry_payment_provider_tests(status, created_at desc);

alter table public.popitry_payment_provider_tests enable row level security;
revoke all on public.popitry_payment_provider_tests from anon, authenticated;
grant all on public.popitry_payment_provider_tests to postgres, service_role;
