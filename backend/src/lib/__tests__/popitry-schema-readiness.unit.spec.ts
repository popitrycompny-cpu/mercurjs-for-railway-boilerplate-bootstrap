import { assessPopitrySchemaReadiness, isCanonicalSupabaseDatabase } from "../popitry-schema-readiness"

describe("Popitry schema readiness", () => {
  const legacyOnly = {
    medusaProduct: false,
    medusaOrder: false,
    medusaCustomer: false,
    medusaSeller: false,
    legacyProducts: true,
    legacyOrders: true,
    legacyUsers: true,
    legacyStores: true,
    migrationState: "not_started",
  }

  it("does not report commerce ready when only legacy Popitry tables exist", () => {
    const result = assessPopitrySchemaReadiness(legacyOnly)
    expect(result.medusaCoreSchemaReady).toBe(false)
    expect(result.legacyPopitrySchemaPresent).toBe(true)
    expect(result.dataMigrationRequired).toBe(true)
    expect(result.readyForCommerce).toBe(false)
  })

  it("requires a verified data migration before cutover when both schemas exist", () => {
    const result = assessPopitrySchemaReadiness({
      ...legacyOnly,
      medusaProduct: true,
      medusaOrder: true,
      medusaCustomer: true,
      medusaSeller: true,
      migrationState: "running",
    })
    expect(result.medusaCoreSchemaReady).toBe(true)
    expect(result.dataMigrationRequired).toBe(true)
    expect(result.readyForCommerce).toBe(false)
  })

  it("allows cutover only after the migration marker is verified", () => {
    const result = assessPopitrySchemaReadiness({
      ...legacyOnly,
      medusaProduct: true,
      medusaOrder: true,
      medusaCustomer: true,
      medusaSeller: true,
      migrationState: "verified",
    })
    expect(result.dataMigrationRequired).toBe(false)
    expect(result.readyForCommerce).toBe(true)
  })

  it("allows a clean Medusa installation without legacy tables", () => {
    const result = assessPopitrySchemaReadiness({
      medusaProduct: true,
      medusaOrder: true,
      medusaCustomer: true,
      medusaSeller: false,
      legacyProducts: false,
      legacyOrders: false,
      legacyUsers: false,
      legacyStores: false,
      migrationState: "not_started",
    })
    expect(result.readyForCommerce).toBe(true)
    expect(result.sellerModuleReady).toBe(false)
  })

  it("recognizes Supabase direct and pooler database URLs only", () => {
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres")).toBe(true)
    expect(isCanonicalSupabaseDatabase("postgresql://user:pass@localhost:5432/postgres")).toBe(false)
    expect(isCanonicalSupabaseDatabase(undefined)).toBe(false)
  })
})
