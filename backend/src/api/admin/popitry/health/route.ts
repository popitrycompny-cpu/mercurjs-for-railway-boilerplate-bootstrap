import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"
import { hasIntegrationEncryptionKey } from "../../../../lib/popitry-integration-secrets"
import { assessPopitrySchemaReadiness, isCanonicalSupabaseDatabase } from "../../../../lib/popitry-schema-readiness"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!req.auth_context?.actor_id) {
    return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  }
  try {
    const db = getPopitryDb()
    const result = await db.query(`
      select
        current_database() as database_name,
        current_setting('server_version') as postgres_version,
        to_regclass('public.product') is not null as medusa_product,
        to_regclass('public.product_variant') is not null as medusa_product_variant,
        to_regclass('public."order"') is not null as medusa_order,
        to_regclass('public.customer') is not null as medusa_customer,
        to_regclass('public.seller') is not null as medusa_seller,
        to_regclass('public.inventory_item') is not null as medusa_inventory_item,
        to_regclass('public.product_category') is not null as medusa_product_category,
        to_regclass('public.payment_collection') is not null as medusa_payment_collection,
        to_regclass('public.products') is not null as legacy_products,
        to_regclass('public.orders') is not null as legacy_orders,
        to_regclass('public.users') is not null as legacy_users,
        to_regclass('public.stores') is not null as legacy_stores,
        exists (
          select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'popitry_payment_provider_configs'
        ) as payment_settings_migration_applied,
        exists (
          select 1 from information_schema.tables
          where table_schema = 'public' and table_name = 'popitry_core_migration_state'
        ) as migration_state_table_present
    `)
    const row = result.rows[0]
    let migrationState = "not_started"
    if (row?.migration_state_table_present === true) {
      const state = await db.query(
        "select status from public.popitry_core_migration_state where migration_key = $1 limit 1",
        ["legacy-popitry-to-medusa-v1"],
      )
      migrationState = String(state.rows[0]?.status || "not_started")
    }
    const schema = assessPopitrySchemaReadiness({
      medusaProduct: row?.medusa_product === true,
      medusaProductVariant: row?.medusa_product_variant === true,
      medusaOrder: row?.medusa_order === true,
      medusaCustomer: row?.medusa_customer === true,
      medusaSeller: row?.medusa_seller === true,
      medusaInventoryItem: row?.medusa_inventory_item === true,
      medusaProductCategory: row?.medusa_product_category === true,
      medusaPaymentCollection: row?.medusa_payment_collection === true,
      legacyProducts: row?.legacy_products === true,
      legacyOrders: row?.legacy_orders === true,
      legacyUsers: row?.legacy_users === true,
      legacyStores: row?.legacy_stores === true,
      migrationState,
    })
    const canonicalSupabaseDatabase = isCanonicalSupabaseDatabase(process.env.DATABASE_URL, process.env.POPITRY_SUPABASE_PROJECT_REF)
    const paymentProviderEncryptionKeyConfigured = hasIntegrationEncryptionKey()
    const paymentSettingsMigrationApplied = row?.payment_settings_migration_applied === true
    return res.status(200).json({
      ok: true,
      service: "popitry-mercur-api",
      databaseConnected: true,
      canonicalSupabaseDatabase,
      ...schema,
      paymentSettingsMigrationApplied,
      paymentProviderEncryptionKeyConfigured,
      readyForMercuryCore: canonicalSupabaseDatabase && schema.readyForCommerce,
      readyForPaymentSettings: canonicalSupabaseDatabase && schema.paymentModuleReady && paymentSettingsMigrationApplied && paymentProviderEncryptionKeyConfigured,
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
      readyForMercuryCore: false,
      readyForPaymentSettings: false,
      timestamp: new Date().toISOString(),
    })
  }
}
