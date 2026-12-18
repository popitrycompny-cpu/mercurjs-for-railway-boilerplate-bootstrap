import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Public, non-sensitive liveness endpoint for Render and uptime monitors.
 * Do not expose database credentials, environment variables, or internal errors.
 */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.status(200).json({
    status: "ok",
    service: "popitry-mercur-api",
    timestamp: new Date().toISOString(),
  })
}
