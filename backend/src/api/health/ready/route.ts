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
  const encryptionKeyConfigured =
    Buffer.from(process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY || "", "base64").length === 32

  let databaseConnected = false
  let medusaSchemaReady = false
  let paymentSchemaReady = false

  try {
    const result = await getPopitryDb().query(`
      select
        to_regclass('public.medusa_migrations') is not null as medusa_migrations,
        to_regclass('public.product') is not null as product_table,
        to_regclass('public.order') is not null as order_table,
        to_regclass('public.popitry_payment_provider_configs') is not null as payment_settings,
        to_regclass('public.popitry_payment_transactions') is not null as payment_transactions,
        to_regclass('public.popitry_payment_webhook_events') is not null as payment_webhooks,
        to_regclass('public.popitry_payment_refunds') is not null as payment_refunds
    `)
    databaseConnected = true
    const row = result.rows[0] || {}
    medusaSchemaReady =
      row.medusa_migrations === true &&
      row.product_table === true &&
      row.order_table === true
    paymentSchemaReady =
      row.payment_settings === true &&
      row.payment_transactions === true &&
      row.payment_webhooks === true &&
      row.payment_refunds === true
  } catch {
    databaseConnected = false
  }

  const checks = {
    databaseConnected,
    canonicalSupabase,
    medusaSchemaReady,
    paymentSchemaReady,
    storageConfigured,
    redisConfigured,
    encryptionKeyConfigured,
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
