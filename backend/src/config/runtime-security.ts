import { isCanonicalSupabaseDatabase } from "../lib/popitry-schema-readiness"

type Environment = Record<string, string | undefined>

export type RuntimeSecurityConfig = {
  jwtSecret: string
  cookieSecret: string
}

const MIN_SECRET_LENGTH = 32
const INSECURE_DEFAULTS = new Set(["supersecret", "password", "changeme", "development", "secret"])

function requireStrongSecret(name: string, value: string | undefined): string {
  const secret = value?.trim() || ""
  if (
    secret.length < MIN_SECRET_LENGTH ||
    INSECURE_DEFAULTS.has(secret.toLowerCase()) ||
    new Set(secret).size < 8
  ) {
    throw new Error(
      `${name} must be configured with at least ${MIN_SECRET_LENGTH} non-demo characters before the hosted or production API can start.`,
    )
  }
  return secret
}

/**
 * Keeps convenient local defaults but refuses demo secrets in hosted or
 * production runtimes. JWT and cookie signing keys must be independent.
 */

export type RuntimeDatabaseConfig = {
  databaseUrl?: string
  canonicalSupabaseDatabase: boolean
  expectedProjectRef?: string
}

export function resolveRuntimeDatabaseConfig(
  env: Environment = process.env,
): RuntimeDatabaseConfig {
  const hosted = Boolean(
    env.RENDER_SERVICE_ID?.trim() ||
    env.RENDER_EXTERNAL_URL?.trim() ||
    env.RAILWAY_ENVIRONMENT?.trim() ||
    env.RAILWAY_PROJECT_ID?.trim() ||
    env.FLY_APP_NAME?.trim() ||
    env.K_SERVICE?.trim() ||
    env.VERCEL?.trim()
  )
  const productionLike = hosted || env.NODE_ENV === "production"
  const databaseUrl = env.DATABASE_URL?.trim()
  const expectedProjectRef = env.POPITRY_SUPABASE_PROJECT_REF?.trim()

  if (!productionLike) {
    return {
      databaseUrl,
      expectedProjectRef,
      canonicalSupabaseDatabase: isCanonicalSupabaseDatabase(databaseUrl, expectedProjectRef),
    }
  }

  if (!databaseUrl) {
    throw new Error("DATABASE_URL must point to the canonical Popitry Supabase PostgreSQL project.")
  }
  if (!expectedProjectRef) {
    throw new Error("POPITRY_SUPABASE_PROJECT_REF must be set to the expected Supabase project ID.")
  }
  if (!isCanonicalSupabaseDatabase(databaseUrl, expectedProjectRef)) {
    throw new Error("DATABASE_URL does not match POPITRY_SUPABASE_PROJECT_REF.")
  }

  return { databaseUrl, expectedProjectRef, canonicalSupabaseDatabase: true }
}

export function resolveRuntimeSecurityConfig(
  env: Environment = process.env,
): RuntimeSecurityConfig {
  const hosted = Boolean(
    env.RENDER_SERVICE_ID?.trim() ||
    env.RENDER_EXTERNAL_URL?.trim() ||
    env.RAILWAY_ENVIRONMENT?.trim() ||
    env.RAILWAY_PROJECT_ID?.trim() ||
    env.FLY_APP_NAME?.trim() ||
    env.K_SERVICE?.trim() ||
    env.VERCEL?.trim()
  )
  const productionLike = hosted || env.NODE_ENV === "production"

  if (!productionLike) {
    return {
      jwtSecret: env.JWT_SECRET?.trim() || "supersecret",
      cookieSecret: env.COOKIE_SECRET?.trim() || "supersecret",
    }
  }

  const jwtSecret = requireStrongSecret("JWT_SECRET", env.JWT_SECRET)
  const cookieSecret = requireStrongSecret("COOKIE_SECRET", env.COOKIE_SECRET)
  if (jwtSecret === cookieSecret) {
    throw new Error("JWT_SECRET and COOKIE_SECRET must be different independent secrets.")
  }

  return { jwtSecret, cookieSecret }
}
