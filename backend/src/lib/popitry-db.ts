import { Pool } from "pg"

let pool: Pool | undefined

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
    const sslMode = (process.env.PGSSLMODE || "").toLowerCase()
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.POPITRY_DB_POOL_MAX || 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: "popitry-mercur-api",
      ssl: sslMode === "disable" || process.env.DATABASE_SSL === "false"
        ? false
        : { rejectUnauthorized: false },
    })
  }

  return pool
}
