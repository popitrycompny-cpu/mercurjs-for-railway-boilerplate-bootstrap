import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Root liveness endpoint used by generic platform probes.
 * Keep the response public and free of operational secrets.
 */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.status(200).json({
    status: "ok",
    service: "popitry-mercur-api",
    health: "/health",
    timestamp: new Date().toISOString(),
  })
}
