import { assessPopitrySchemaReadiness, isCanonicalSupabaseDatabase } from "../popitry-schema-readiness"

describe("Popitry schema readiness", () => {
  const legacyOnly = {
    medusaProduct: false,
    medusaProductVariant: false,
    medusaOrder: false,
    medusaCustomer: false,
    medusaSeller: false,
    medusaInventoryItem: false,
    medusaProductCategory: false,
    medusaPaymentCollection: false,
    legacyProducts: true,
    legacyOrders: true,
    legacyUsers: true,
    legacyStores: true,
    migrationState: "not_started",
  }

  const medusaReady = {
    medusaProduct: true,
    medusaProductVariant: true,
    medusaOrder: true,
    medusaCustomer: true,
    medusaSeller: true,
    medusaInventoryItem: true,
    medusaProductCategory: true,
    medusaPaymentCollection: true,
    legacyProducts: false,
    legacyOrders: false,
    legacyUsers: false,
    legacyStores: false,
    migrationState: "not_started",
  }

  it("blocks cutover when any legacy Popitry commerce tables remain", () => {
    const result = assessPopitrySchemaReadiness({
      ...legacyOnly,
      legacyOrders: false,
      legacyUsers: false,
      legacyStores: false,
    })
    expect(result.legacyPopitrySchemaPresent).toBe(true)
    expect(result.dataMigrationRequired).toBe(true)
    expect(result.readyForCommerce).toBe(false)
  })

  it("does not report commerce ready when only legacy Popitry tables exist", () => {
    const result = assessPopitrySchemaReadiness(legacyOnly)
    expect(result.medusaCoreSchemaReady).toBe(false)
    expect(result.legacyPopitrySchemaPresent).toBe(true)
    expect(result.dataMigrationRequired).toBe(true)
    expect(result.readyForCommerce).toBe(false)
  })

  it("requires a verified data migration before cutover when both schemas exist", () => {
    const result = assessPopitrySchemaReadiness({
      ...medusaReady,
      legacyProducts: true,
      legacyOrders: true,
      legacyUsers: true,
      legacyStores: true,
      migrationState: "running",
    })
    expect(result.medusaCoreSchemaReady).toBe(true)
    expect(result.dataMigrationRequired).toBe(true)
    expect(result.readyForCommerce).toBe(false)
  })

  it("allows cutover only after the migration marker is verified", () => {
    const result = assessPopitrySchemaReadiness({
      ...medusaReady,
      legacyProducts: true,
      legacyOrders: true,
      legacyUsers: true,
      legacyStores: true,
      migrationState: "verified",
    })
    expect(result.dataMigrationRequired).toBe(false)
    expect(result.readyForCommerce).toBe(true)
  })

  it("requires the MercurJS seller module for marketplace readiness", () => {
    const result = assessPopitrySchemaReadiness({ ...medusaReady, medusaSeller: false })
    expect(result.sellerModuleReady).toBe(false)
    expect(result.readyForCommerce).toBe(false)
  })

  it("reports payment-module readiness separately from the commerce core", () => {
    const result = assessPopitrySchemaReadiness({ ...medusaReady, medusaPaymentCollection: false })
    expect(result.readyForCommerce).toBe(true)
    expect(result.paymentModuleReady).toBe(false)
  })

  it("recognizes Supabase direct and pooler database URLs only", () => {
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://postgres.xakkmdhjsfajsgqbeqdt:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://postgres.wrong-project:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres", "xakkmdhjsfajsgqbeqdt")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@db.wrong-project.supabase.co:5432/postgres", "xakkmdhjsfajsgqbeqdt")).toBe(false)
    expect(isCanonicalSupabaseDatabase("postgresql://postgres.xakkmdhjsfajsgqbeqdt:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres", "xakkmdhjsfajsgqbeqdt")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://postgres.wrong-project:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres", "xakkmdhjsfajsgqbeqdt")).toBe(false)
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@localhost:5432/postgres")).toBe(false)
    expect(isCanonicalSupabaseDatabase(undefined)).toBe(false)
  })
})
