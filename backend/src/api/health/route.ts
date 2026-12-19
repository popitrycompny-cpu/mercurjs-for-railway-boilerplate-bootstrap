import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Public, non-sensitive liveness endpoint for Render and uptime monitors.
 * Do not expose database credentials, environment variables, or internal errors.
 */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  // This public liveness response is read cross-origin by the Mercury admin UI.
  // Keep CORS narrowly scoped; never expose credentials or internal diagnostics.
  res.setHeader("Access-Control-Allow-Origin", "https://popitry-mercur-admin.onrender.com")
  res.setHeader("Vary", "Origin")
  res.setHeader("Cache-Control", "no-store")
  res.status(200).json({
    status: "ok",
    service: "popitry-mercur-api",
    timestamp: new Date().toISOString(),
  })
}
