export type PopitrySchemaSnapshot = {
  medusaProduct: boolean
  medusaProductVariant: boolean
  medusaOrder: boolean
  medusaCustomer: boolean
  medusaSeller: boolean
  medusaInventoryItem: boolean
  medusaProductCategory: boolean
  medusaPaymentCollection: boolean
  legacyProducts: boolean
  legacyOrders: boolean
  legacyUsers: boolean
  legacyStores: boolean
  migrationState: string
}

export function isCanonicalSupabaseDatabase(databaseUrl: string | undefined, expectedProjectRef?: string): boolean {
  try {
    const url = new URL(databaseUrl || "")
    const host = url.hostname.toLowerCase()
    const expected = expectedProjectRef?.trim()
    if (!host.endsWith(".supabase.co") && !host.endsWith(".pooler.supabase.com")) return false
    if (!expected) return true

    if (host === `db.${expected}.supabase.co` || host === `${expected}.supabase.co`) return true
    if (host.endsWith(".pooler.supabase.com")) {
      const username = decodeURIComponent(url.username)
      return username === `postgres.${expected}` || username.endsWith(`.${expected}`)
    }
    return false
  } catch {
    return false
  }
}

export function assessPopitrySchemaReadiness(snapshot: PopitrySchemaSnapshot) {
  const medusaCoreSchemaReady =
    snapshot.medusaProduct &&
    snapshot.medusaProductVariant &&
    snapshot.medusaOrder &&
    snapshot.medusaCustomer &&
    snapshot.medusaSeller &&
    snapshot.medusaInventoryItem &&
    snapshot.medusaProductCategory
  const sellerModuleReady = snapshot.medusaSeller
  const paymentModuleReady = snapshot.medusaPaymentCollection
  const legacyPopitrySchemaPresent =
    snapshot.legacyProducts || snapshot.legacyOrders || snapshot.legacyUsers || snapshot.legacyStores
  const legacyDataMigrationVerified = snapshot.migrationState === "verified"
  const dataMigrationRequired = legacyPopitrySchemaPresent && !legacyDataMigrationVerified

  return {
    medusaCoreSchemaReady,
    sellerModuleReady,
    paymentModuleReady,
    legacyPopitrySchemaPresent,
    migrationState: snapshot.migrationState || "not_started",
    legacyDataMigrationVerified,
    dataMigrationRequired,
    readyForCommerce: medusaCoreSchemaReady && !dataMigrationRequired,
  }
}
