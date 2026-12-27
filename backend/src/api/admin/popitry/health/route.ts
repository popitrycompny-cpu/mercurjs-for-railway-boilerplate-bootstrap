import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!req.auth_context?.actor_id) {
    return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  }
  try {
    const result = await getPopitryDb().query("select current_database() as database_name, current_setting('server_version') as postgres_version")
    return res.status(200).json({
      ok: true,
      service: "popitry-mercur-api",
      databaseConnected: true,
      database: result.rows[0]?.database_name,
      postgresVersion: result.rows[0]?.postgres_version,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Popitry Mercury database health failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({
      ok: false,
      service: "popitry-mercur-api",
      databaseConnected: false,
      timestamp: new Date().toISOString(),
    })
  }
}
