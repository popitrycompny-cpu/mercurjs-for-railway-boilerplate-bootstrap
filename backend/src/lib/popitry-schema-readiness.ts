export type PopitrySchemaSnapshot = {
  medusaProduct: boolean
  medusaOrder: boolean
  medusaCustomer: boolean
  medusaSeller: boolean
  legacyProducts: boolean
  legacyOrders: boolean
  legacyUsers: boolean
  legacyStores: boolean
  migrationState: string
}

export function isCanonicalSupabaseDatabase(databaseUrl: string | undefined): boolean {
  try {
    const host = new URL(databaseUrl || "").hostname.toLowerCase()
    return host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com")
  } catch {
    return false
  }
}

export function assessPopitrySchemaReadiness(snapshot: PopitrySchemaSnapshot) {
  const medusaCoreSchemaReady =
    snapshot.medusaProduct && snapshot.medusaOrder && snapshot.medusaCustomer
  const sellerModuleReady = snapshot.medusaSeller
  const legacyPopitrySchemaPresent =
    snapshot.legacyProducts && snapshot.legacyOrders && snapshot.legacyUsers && snapshot.legacyStores
  const legacyDataMigrationVerified = snapshot.migrationState === "verified"
  const dataMigrationRequired = legacyPopitrySchemaPresent && !legacyDataMigrationVerified

  return {
    medusaCoreSchemaReady,
    sellerModuleReady,
    legacyPopitrySchemaPresent,
    migrationState: snapshot.migrationState || "not_started",
    legacyDataMigrationVerified,
    dataMigrationRequired,
    readyForCommerce: medusaCoreSchemaReady && !dataMigrationRequired,
  }
}
