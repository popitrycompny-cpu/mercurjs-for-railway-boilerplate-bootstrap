type Environment = Record<string, string | undefined>

export type RuntimeSecurityConfig = {
  jwtSecret: string
  cookieSecret: string
}

const MIN_SECRET_LENGTH = 32
const INSECURE_DEFAULTS = new Set(["supersecret", "password", "changeme", "development"])

function requireStrongSecret(name: string, value: string | undefined): string {
  const secret = value?.trim() || ""
  if (secret.length < MIN_SECRET_LENGTH || INSECURE_DEFAULTS.has(secret.toLowerCase())) {
    throw new Error(
      `${name} must be configured with at least ${MIN_SECRET_LENGTH} characters before the hosted or production API can start.`,
    )
  }
  return secret
}

/**
 * Keeps convenient local defaults but refuses Medusa's documented demo secret
 * fallbacks in any hosted or production runtime.
 */
export function resolveRuntimeSecurityConfig(
  env: Environment = process.env,
): RuntimeSecurityConfig {
  const hosted = Boolean(env.RENDER_SERVICE_ID?.trim() || env.RENDER_EXTERNAL_URL?.trim())
  const productionLike = hosted || env.NODE_ENV === "production"

  if (!productionLike) {
    return {
      jwtSecret: env.JWT_SECRET?.trim() || "supersecret",
      cookieSecret: env.COOKIE_SECRET?.trim() || "supersecret",
    }
  }

  return {
    jwtSecret: requireStrongSecret("JWT_SECRET", env.JWT_SECRET),
    cookieSecret: requireStrongSecret("COOKIE_SECRET", env.COOKIE_SECRET),
  }
}
