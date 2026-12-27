import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!req.auth_context?.actor_id) {
    return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  }
  try {
    const result = await getPopitryDb().query(`
      select
        current_database() as database_name,
        current_setting('server_version') as postgres_version,
        exists (
          select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'popitry_payment_provider_configs'
        ) as payment_settings_migration_applied
    `)
    let isSupabase = false
    try {
      const host = new URL(String(process.env.DATABASE_URL || "")).hostname.toLowerCase()
      isSupabase = host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com")
    } catch {
      isSupabase = false
    }
    const row = result.rows[0]
    return res.status(200).json({
      ok: true,
      service: "popitry-mercur-api",
      databaseConnected: true,
      canonicalSupabaseDatabase: isSupabase,
      paymentSettingsMigrationApplied: row?.payment_settings_migration_applied === true,
      database: row?.database_name,
      postgresVersion: row?.postgres_version,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Popitry Mercury database health failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({
      ok: false,
      service: "popitry-mercur-api",
      databaseConnected: false,
      canonicalSupabaseDatabase: false,
      paymentSettingsMigrationApplied: false,
      timestamp: new Date().toISOString(),
    })
  }
}
