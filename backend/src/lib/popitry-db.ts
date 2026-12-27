import { Pool } from "pg"
import { isCanonicalSupabaseDatabase } from "./popitry-schema-readiness"

let pool: Pool | undefined

export type PopitryDatabaseEnvironment = Record<string, string | undefined>

/**
 * Supabase connections must always use TLS and verify the server certificate.
 * A custom CA can be supplied for private PostgreSQL deployments.
 */
export function getPopitryDbSslConfig(env: PopitryDatabaseEnvironment = process.env) {
  const canonicalSupabase = isCanonicalSupabaseDatabase(env.DATABASE_URL)
  const sslMode = (env.PGSSLMODE || "").toLowerCase()
  const explicitlyDisabled = sslMode === "disable" || env.DATABASE_SSL === "false"

  if (canonicalSupabase && explicitlyDisabled) {
    throw new Error("TLS cannot be disabled for the canonical Supabase database.")
  }
  if (explicitlyDisabled) return false
  if (!canonicalSupabase && env.NODE_ENV !== "production" && env.DATABASE_SSL !== "true") {
    return false
  }

  const ca = env.DATABASE_SSL_CA?.replace(/\\n/g, "\n")
  return {
    rejectUnauthorized: canonicalSupabase || env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
    ...(ca ? { ca } : {}),
  }
}

/**
 * One bounded PostgreSQL pool shared by Popitry's custom admin APIs and
 * payment-provider adapters. DATABASE_URL must point at the canonical
 * Popitry Supabase PostgreSQL database in production.
 */
export function getPopitryDb(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.")
  }

  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.POPITRY_DB_POOL_MAX || 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: "popitry-mercur-api",
      ssl: getPopitryDbSslConfig(),
    })
  }

  return pool
}
