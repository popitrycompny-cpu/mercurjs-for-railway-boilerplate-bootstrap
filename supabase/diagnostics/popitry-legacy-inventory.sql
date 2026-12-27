-- POPITRY LEGACY DATABASE INVENTORY
-- Read-only diagnostic. Contains no raw customer records, password hashes, tokens or secrets.
-- Run against the expected Supabase project before designing/applying the legacy-to-Medusa import.
-- Do not add DDL, UPDATE, INSERT or DELETE statements to this file.

-- 1) Database identity and table inventory.
select current_database() as database_name, current_setting('server_version') as postgres_version, now() as inspected_at;
select count(*)::bigint as public_base_tables
from information_schema.tables
where table_schema='public' and table_type='BASE TABLE';

select relname as table_name, n_live_tup::bigint as estimated_rows
from pg_stat_user_tables
where schemaname='public'
order by relname;

-- 2) Legacy Popitry versus MercurJS/Medusa schema presence.
select
  to_regclass('public.users') is not null as legacy_users,
  to_regclass('public.customers') is not null as legacy_customers,
  to_regclass('public.stores') is not null as legacy_stores,
  to_regclass('public.products') is not null as legacy_products,
  to_regclass('public.product_variants') is not null as legacy_product_variants,
  to_regclass('public.orders') is not null as legacy_orders,
  to_regclass('public.order_items') is not null as legacy_order_items,
  to_regclass('public.reviews') is not null as legacy_reviews,
  to_regclass('public.product') is not null as medusa_product,
  to_regclass('public.product_variant') is not null as medusa_product_variant,
  to_regclass('public."order"') is not null as medusa_order,
  to_regclass('public.customer') is not null as medusa_customer,
  to_regclass('public.seller') is not null as medusa_seller,
  to_regclass('public.inventory_item') is not null as medusa_inventory_item,
  to_regclass('public.product_category') is not null as medusa_product_category,
  to_regclass('public.payment_collection') is not null as medusa_payment_collection,
  to_regclass('public.popitry_core_migration_state') is not null as migration_state_table,
  to_regclass('public.popitry_payment_provider_configs') is not null as payment_provider_settings_table;

-- 3) Exact row counts for core legacy tables.
select 'users' as table_name,count(*)::bigint as rows from public.users
union all select 'customers',count(*) from public.customers
union all select 'stores',count(*) from public.stores
union all select 'products',count(*) from public.products
union all select 'product_variants',count(*) from public.product_variants
union all select 'categories',count(*) from public.categories
union all select 'orders',count(*) from public.orders
union all select 'order_items',count(*) from public.order_items
union all select 'reviews',count(*) from public.reviews
union all select 'payment_transactions',count(*) from public.payment_transactions
union all select 'payment_events',count(*) from public.payment_events
union all select 'payment_refunds',count(*) from public.payment_refunds
union all select 'ledger_entries',count(*) from public.ledger_entries
union all select 'wallets',count(*) from public.wallets
union all select 'wallet_transactions',count(*) from public.wallet_transactions
union all select 'payout_requests',count(*) from public.payout_requests
order by table_name;

-- 4) Account roles and password-hash format only; never return password hashes.
select role,coalesce(seller_status,'(null)') as seller_status,count(*)::bigint as users
from public.users
group by role,seller_status
order by role,seller_status;

select
  case
    when password_hash ~ '^\$2[aby]\ then 'bcrypt'
    when password_hash like '$argon2%' then 'argon2'
    when password_hash like '$scrypt%' then 'scrypt'
    when password_hash ~ '^[0-9a-fA-F]{64}$' then 'sha256-hex'
    when password_hash is null or password_hash='' then 'missing'
    else 'other'
  end as password_hash_format,
  count(*)::bigint as users
from public.users
group by 1
order by 1;

-- 5) Ownership and relationship integrity. Counts only; no identifiers.
select
  count(*)::bigint as stores_total,
  count(*) filter(where owner_id is null)::bigint as stores_without_owner,
  count(*) filter(where owner_id is not null and not exists(select 1 from public.users u where u.id=stores.owner_id))::bigint as stores_orphan_owner
from public.stores;

select
  count(*)::bigint as products_total,
  count(*) filter(where store_id is null)::bigint as products_without_store,
  count(*) filter(where store_id is not null and not exists(select 1 from public.stores s where s.id=products.store_id))::bigint as products_orphan_store,
  count(*) filter(where seller_id is null)::bigint as products_without_seller
from public.products;

select
  count(*)::bigint as order_items_total,
  count(*) filter(where product_id is not null and not exists(select 1 from public.products p where p.id=order_items.product_id))::bigint as order_items_orphan_product,
  count(*) filter(where store_id is not null and not exists(select 1 from public.stores s where s.id=order_items.store_id))::bigint as order_items_orphan_store
from public.order_items;

select
  count(*)::bigint as reviews_total,
  count(*) filter(where product_id is not null and not exists(select 1 from public.products p where p.id=reviews.product_id))::bigint as reviews_orphan_product,
  count(*) filter(where user_id is not null and not exists(select 1 from public.users u where u.id=reviews.user_id))::bigint as reviews_orphan_user
from public.reviews;

-- 6) Order and seller-money reconciliation.
select status,payment_status,currency,count(*)::bigint as orders,sum(total)::numeric(18,2) as order_total
from public.orders
group by status,payment_status,currency
order by status,payment_status,currency;

select
  count(*) filter(where abs(coalesce(commission_amount,0)-round(coalesce(line_total,0)*coalesce(commission_rate,0)/100,2))>0.01)::bigint as commission_formula_mismatches,
  count(*) filter(where abs(coalesce(seller_net_amount,0)-(coalesce(line_total,0)-coalesce(commission_amount,0)))>0.01)::bigint as seller_net_mismatches
from public.order_items;

select
  count(*)::bigint as ledger_entries,
  coalesce(sum(amount),0)::numeric(18,2) as ledger_amount
from public.ledger_entries;

select
  count(*)::bigint as payment_transactions,
  coalesce(sum(amount),0)::numeric(18,2) as payment_amount
from public.payment_transactions;

-- 7) Legacy admin retirement readiness. No token hashes or secret material are returned.
select
  (select count(*) from public.adminium_api_sessions)::bigint as adminium_sessions_total,
  (select count(*) from public.adminium_api_sessions where expires_at>now() and revoked_at is null)::bigint as adminium_sessions_active,
  (select count(*) from public.adminium_bootstrap_tokens)::bigint as adminium_bootstrap_tokens_total,
  (select count(*) from public.adminium_bootstrap_tokens where expires_at>now() and used_at is null)::bigint as adminium_bootstrap_tokens_active,
  (select count(*) from public.adminium_integrations)::bigint as adminium_integrations_total,
  (select count(*) from public.adminium_integrations where secret_ciphertext is not null and secret_ciphertext<>'')::bigint as adminium_integrations_with_secret,
  (select count(*) from public.adminium_integrations where enabled)::bigint as adminium_integrations_enabled,
  (select count(*) from public.cloud_admin_bootstrap_tokens where expires_at>now() and used_at is null)::bigint as cloud_admin_bootstrap_tokens_active,
  (select count(*) from public.cloud_admin_users)::bigint as cloud_admin_users_total,
  (select count(*) from public.cloud_admin_sessions where expires_at>now())::bigint as cloud_admin_sessions_active;

-- 8) RLS and direct client grants. RLS with no policy denies client access; do not add blanket policies.
select
  count(*)::bigint as public_tables,
  count(*) filter(where c.relrowsecurity)::bigint as rls_enabled_tables,
  count(*) filter(where not c.relrowsecurity)::bigint as rls_disabled_tables
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r';

select table_name,grantee,privilege_type
from information_schema.role_table_grants
where table_schema='public'
  and grantee in ('anon','authenticated')
  and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')
order by table_name,grantee,privilege_type;
 then 'bcrypt'
    when password_hash like '$argon2%' then 'argon2'
    when password_hash like '$scrypt%' then 'scrypt'
    when password_hash ~ '^[0-9a-fA-F]{64}$' then 'sha256-hex'
    when password_hash is null or password_hash='' then 'missing'
    else 'other'
  end as password_hash_format,
  count(*)::bigint as users
from public.users
group by 1
order by 1;

-- 5) Ownership and relationship integrity. Counts only; no identifiers.
select
  count(*)::bigint as stores_total,
  count(*) filter(where owner_id is null)::bigint as stores_without_owner,
  count(*) filter(where owner_id is not null and not exists(select 1 from public.users u where u.id=stores.owner_id))::bigint as stores_orphan_owner
from public.stores;

select
  count(*)::bigint as products_total,
  count(*) filter(where store_id is null)::bigint as products_without_store,
  count(*) filter(where store_id is not null and not exists(select 1 from public.stores s where s.id=products.store_id))::bigint as products_orphan_store,
  count(*) filter(where seller_id is null)::bigint as products_without_seller
from public.products;

select
  count(*)::bigint as order_items_total,
  count(*) filter(where product_id is not null and not exists(select 1 from public.products p where p.id=order_items.product_id))::bigint as order_items_orphan_product,
  count(*) filter(where store_id is not null and not exists(select 1 from public.stores s where s.id=order_items.store_id))::bigint as order_items_orphan_store
from public.order_items;

select
  count(*)::bigint as reviews_total,
  count(*) filter(where product_id is not null and not exists(select 1 from public.products p where p.id=reviews.product_id))::bigint as reviews_orphan_product,
  count(*) filter(where user_id is not null and not exists(select 1 from public.users u where u.id=reviews.user_id))::bigint as reviews_orphan_user
from public.reviews;

-- 6) Order and seller-money reconciliation.
select status,payment_status,currency,count(*)::bigint as orders,sum(total)::numeric(18,2) as order_total
from public.orders
group by status,payment_status,currency
order by status,payment_status,currency;

select
  count(*) filter(where abs(coalesce(commission_amount,0)-round(coalesce(line_total,0)*coalesce(commission_rate,0)/100,2))>0.01)::bigint as commission_formula_mismatches,
  count(*) filter(where abs(coalesce(seller_net_amount,0)-(coalesce(line_total,0)-coalesce(commission_amount,0)))>0.01)::bigint as seller_net_mismatches
from public.order_items;

select
  count(*)::bigint as ledger_entries,
  coalesce(sum(amount),0)::numeric(18,2) as ledger_amount
from public.ledger_entries;

select
  count(*)::bigint as payment_transactions,
  coalesce(sum(amount),0)::numeric(18,2) as payment_amount
from public.payment_transactions;

-- 7) Legacy admin retirement readiness. No token hashes or secret material are returned.
select
  (select count(*) from public.adminium_api_sessions)::bigint as adminium_sessions_total,
  (select count(*) from public.adminium_api_sessions where expires_at>now() and revoked_at is null)::bigint as adminium_sessions_active,
  (select count(*) from public.adminium_bootstrap_tokens)::bigint as adminium_bootstrap_tokens_total,
  (select count(*) from public.adminium_bootstrap_tokens where expires_at>now() and used_at is null)::bigint as adminium_bootstrap_tokens_active,
  (select count(*) from public.adminium_integrations)::bigint as adminium_integrations_total,
  (select count(*) from public.adminium_integrations where secret_ciphertext is not null and secret_ciphertext<>'')::bigint as adminium_integrations_with_secret,
  (select count(*) from public.adminium_integrations where enabled)::bigint as adminium_integrations_enabled,
  (select count(*) from public.cloud_admin_bootstrap_tokens where expires_at>now() and used_at is null)::bigint as cloud_admin_bootstrap_tokens_active,
  (select count(*) from public.cloud_admin_users)::bigint as cloud_admin_users_total,
  (select count(*) from public.cloud_admin_sessions where expires_at>now())::bigint as cloud_admin_sessions_active;

-- 8) RLS and direct client grants. RLS with no policy denies client access; do not add blanket policies.
select
  count(*)::bigint as public_tables,
  count(*) filter(where c.relrowsecurity)::bigint as rls_enabled_tables,
  count(*) filter(where not c.relrowsecurity)::bigint as rls_disabled_tables
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r';

select table_name,grantee,privilege_type
from information_schema.role_table_grants
where table_schema='public'
  and grantee in ('anon','authenticated')
  and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')
order by table_name,grantee,privilege_type;
