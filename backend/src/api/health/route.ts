import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Public, non-sensitive liveness endpoint for Render and uptime monitors.
 * Do not expose database credentials, environment variables, or internal errors.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  // Only the current Cloudflare Pages Admin and the retained Render rollback
  // host may read this endpoint cross-origin. Never use wildcard CORS here.
  const allowedOrigins = new Set(
    (process.env.ADMIN_CORS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  )
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : ""
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin)
  }
  res.setHeader("Vary", "Origin")
  res.setHeader("Cache-Control", "no-store")
  res.status(200).json({
    status: "ok",
    service: "popitry-mercur-api",
    timestamp: new Date().toISOString(),
  })
}
