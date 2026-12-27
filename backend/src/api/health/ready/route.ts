import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../lib/popitry-db"

const requiredStorageKeys = [
  "S3_FILE_URL",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ENDPOINT",
] as const

export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  const databaseUrl = process.env.DATABASE_URL || ""
  let canonicalSupabase = false
  try {
    const host = new URL(databaseUrl).hostname.toLowerCase()
    canonicalSupabase = host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com")
  } catch {
    canonicalSupabase = false
  }

  const storageConfigured = requiredStorageKeys.every((key) => Boolean(process.env[key]?.trim()))
  const redisConfigured = Boolean(process.env.REDIS_URL?.trim())

  let databaseConnected = false
  let medusaCoreReady = false
  let popitrySchemaReady = false
  let paymentSchemaReady = false
  let vaultAvailable = false

  try {
    const result = await getPopitryDb().query(`
      select
        to_regclass('public.medusa_migrations') is not null as medusa_migrations,
        to_regclass('public."user"') is not null as medusa_user,
        to_regclass('public.auth_identity') is not null as medusa_auth_identity,
        to_regclass('public.products') is not null as popitry_products,
        to_regclass('public.orders') is not null as popitry_orders,
        to_regclass('public.users') is not null as popitry_users,
        to_regclass('public.stores') is not null as popitry_stores,
        to_regclass('public.popitry_payment_provider_configs') is not null as payment_configs,
        to_regclass('public.payment_transactions') is not null as payment_transactions,
        to_regclass('public.payment_events') is not null as payment_events,
        to_regclass('public.payment_refunds') is not null as payment_refunds,
        to_regclass('vault.decrypted_secrets') is not null as vault_available
    `)
    databaseConnected = true
    const row = result.rows[0] || {}
    medusaCoreReady =
      row.medusa_migrations === true &&
      row.medusa_user === true &&
      row.medusa_auth_identity === true
    popitrySchemaReady =
      row.popitry_products === true &&
      row.popitry_orders === true &&
      row.popitry_users === true &&
      row.popitry_stores === true
    paymentSchemaReady =
      row.payment_configs === true &&
      row.payment_transactions === true &&
      row.payment_events === true &&
      row.payment_refunds === true
    vaultAvailable = row.vault_available === true
  } catch {
    databaseConnected = false
  }

  const checks = {
    databaseConnected,
    canonicalSupabase,
    medusaCoreReady,
    popitrySchemaReady,
    paymentSchemaReady,
    vaultAvailable,
    storageConfigured,
    redisConfigured,
  }
  const ready = Object.values(checks).every(Boolean)

  res.setHeader("Cache-Control", "no-store")
  return res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    service: "popitry-mercur-api",
    checks,
    timestamp: new Date().toISOString(),
  })
}
