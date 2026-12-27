import { resolveRuntimeDatabaseConfig, resolveRuntimeSecurityConfig } from "../runtime-security"

describe("resolveRuntimeSecurityConfig", () => {
  it("keeps demo defaults for local development only", () => {
    expect(resolveRuntimeSecurityConfig({ NODE_ENV: "development" })).toEqual({
      jwtSecret: "supersecret",
      cookieSecret: "supersecret",
    })
  })

  it("rejects missing secrets on Render even when NODE_ENV is not production", () => {
    expect(() => resolveRuntimeSecurityConfig({
      NODE_ENV: "development",
      RENDER_SERVICE_ID: "srv-popitry",
    })).toThrow("JWT_SECRET must be configured")
  })

  it("rejects missing secrets on Railway hosted runtime", () => {
    expect(() => resolveRuntimeSecurityConfig({
      NODE_ENV: "development",
      RAILWAY_ENVIRONMENT: "production",
    })).toThrow("JWT_SECRET must be configured")
  })

  it("rejects short and known demo secrets in production", () => {
    expect(() => resolveRuntimeSecurityConfig({
      NODE_ENV: "production",
      JWT_SECRET: "supersecret",
      COOKIE_SECRET: "a-short-secret",
    })).toThrow("JWT_SECRET must be configured")
  })

  it("rejects identical JWT and cookie secrets", () => {
    const secret = "9Fh4!pQ8zV2@wK6#sN3$yR7&bT5^mL1?"
    expect(() => resolveRuntimeSecurityConfig({
      NODE_ENV: "production",
      JWT_SECRET: secret,
      COOKIE_SECRET: secret,
    })).toThrow("must be different independent secrets")
  })

  it("accepts independent strong secrets in production", () => {
    expect(resolveRuntimeSecurityConfig({
      NODE_ENV: "production",
      JWT_SECRET: "9Fh4!pQ8zV2@wK6#sN3$yR7&bT5^mL1?",
      COOKIE_SECRET: "3Kx7@vN2!qR9#dF5$pH8&wM4^zT6!cB1",
    })).toEqual({
      jwtSecret: "9Fh4!pQ8zV2@wK6#sN3$yR7&bT5^mL1?",
      cookieSecret: "3Kx7@vN2!qR9#dF5$pH8&wM4^zT6!cB1",
    })
  })
})


describe("resolveRuntimeDatabaseConfig", () => {
  it("requires a Supabase URL and expected project reference in production", () => {
    expect(() => resolveRuntimeDatabaseConfig({ NODE_ENV: "production" })).toThrow("DATABASE_URL must point")
  })

  it("rejects a non-Supabase production database", () => {
    expect(() => resolveRuntimeDatabaseConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres",
      POPITRY_SUPABASE_PROJECT_REF: "xakkmdhjsfajsgqbeqdt",
    })).toThrow("does not match")
  })

  it("accepts the exact production Supabase direct connection", () => {
    expect(resolveRuntimeDatabaseConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db.xakkmdhjsfajsgqbeqdt.supabase.co:5432/postgres",
      POPITRY_SUPABASE_PROJECT_REF: "xakkmdhjsfajsgqbeqdt",
    }).canonicalSupabaseDatabase).toBe(true)
  })

  it("accepts the expected Supabase pooler project encoded in the username", () => {
    expect(resolveRuntimeDatabaseConfig({
      RENDER_SERVICE_ID: "srv-popitry",
      DATABASE_URL: "postgresql://postgres.xakkmdhjsfajsgqbeqdt:p@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
      POPITRY_SUPABASE_PROJECT_REF: "xakkmdhjsfajsgqbeqdt",
    }).canonicalSupabaseDatabase).toBe(true)
  })

  it("rejects a different Supabase project even when it is a valid Supabase URL", () => {
    expect(() => resolveRuntimeDatabaseConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://u:p@db.nzgghluxbfxcvzbfwjfk.supabase.co:5432/postgres",
      POPITRY_SUPABASE_PROJECT_REF: "xakkmdhjsfajsgqbeqdt",
    })).toThrow("does not match")
  })
})
