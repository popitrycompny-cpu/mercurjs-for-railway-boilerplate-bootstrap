-- Vault-backed payment-provider credentials shared by MercurJS and Supabase Edge Functions.
-- Only trusted backend roles can call the reader RPC; public client roles receive no access.

grant execute on function vault.create_secret(text, text, text, uuid) to postgres, service_role;
grant execute on function vault.update_secret(uuid, text, text, text, uuid) to postgres, service_role;

create or replace function public.popitry_get_payment_provider_config(
  p_provider text,
  p_mode text default 'live'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  config_row record;
  secret_json jsonb;
begin
  if p_provider not in ('iyzico', 'paytr', 'stripe') or p_mode not in ('test', 'live') then
    return null;
  end if;

  select provider, mode, enabled, base_url, credentials_ciphertext,
         credentials_iv, credentials_key_version, last_test_status
    into config_row
    from public.popitry_payment_provider_configs
   where provider = p_provider
     and mode = p_mode
     and enabled = true
   limit 1;

  if not found
     or config_row.credentials_key_version <> 2
     or config_row.credentials_iv <> 'vault'
     or config_row.credentials_ciphertext is null then
    return null;
  end if;

  if p_mode = 'live'
     and coalesce(config_row.last_test_status, '') not in ('test_payment_verified', 'webhook_verified') then
    return null;
  end if;

  if p_mode = 'test'
     and coalesce(config_row.last_test_status, '') not in ('connection_verified', 'test_payment_verified', 'webhook_verified') then
    return null;
  end if;

  select decrypted_secret::jsonb
    into secret_json
    from vault.decrypted_secrets
   where id = config_row.credentials_ciphertext::uuid
   limit 1;

  if secret_json is null or jsonb_typeof(secret_json) <> 'object' then
    return null;
  end if;

  return jsonb_build_object(
    'provider', config_row.provider,
    'mode', config_row.mode,
    'enabled', config_row.enabled,
    'base_url', config_row.base_url,
    'last_test_status', config_row.last_test_status,
    'credentials', secret_json
  );
exception
  when others then
    return null;
end;
$function$;

revoke all on function public.popitry_get_payment_provider_config(text, text) from public, anon, authenticated;
grant execute on function public.popitry_get_payment_provider_config(text, text) to postgres, service_role;

comment on function public.popitry_get_payment_provider_config(text, text) is
  'Returns enabled, test-verified provider configuration and Vault-decrypted credentials to trusted server roles only.';
