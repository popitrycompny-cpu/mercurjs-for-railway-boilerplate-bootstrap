import { getPopitryDbSslConfig } from "../popitry-db"

describe("Popitry PostgreSQL TLS configuration", () => {
  it("verifies TLS certificates by default for Supabase", () => {
    expect(getPopitryDbSslConfig({
      DATABASE_URL: "postgresql://u:p@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres",
    })).toEqual({ rejectUnauthorized: true })
  })

  it("does not allow disabling TLS for Supabase", () => {
    expect(() => getPopitryDbSslConfig({
      DATABASE_URL: "postgresql://u:p@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres",
      DATABASE_SSL: "false",
    })).toThrow("TLS cannot be disabled")
  })

  it("does not allow PGSSLMODE=disable for Supabase", () => {
    expect(() => getPopitryDbSslConfig({
      DATABASE_URL: "postgresql://u:p@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres",
      PGSSLMODE: "disable",
    })).toThrow("TLS cannot be disabled")
  })

  it("keeps local development databases on plaintext unless TLS is requested", () => {
    expect(getPopitryDbSslConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://u:p@localhost:5432/postgres",
    })).toBe(false)
  })

  it("verifies TLS by default for non-Supabase production databases", () => {
    expect(getPopitryDbSslConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres",
    })).toEqual({ rejectUnauthorized: true })
  })

  it("allows explicit TLS disable only for non-Supabase local databases", () => {
    expect(getPopitryDbSslConfig({
      DATABASE_URL: "postgresql://u:p@localhost:5432/postgres",
      DATABASE_SSL: "false",
    })).toBe(false)
  })

  it("supports a custom CA while keeping verification enabled", () => {
    expect(getPopitryDbSslConfig({
      DATABASE_URL: "postgresql://u:p@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres",
      DATABASE_SSL_CA: "root-cert",
      DATABASE_SSL_REJECT_UNAUTHORIZED: "false",
    })).toEqual({ rejectUnauthorized: true, ca: "root-cert" })
  })
})
