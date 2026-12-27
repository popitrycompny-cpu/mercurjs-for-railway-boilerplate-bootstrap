import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

const POPITRY_CORE_API_URL =
  "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-core-api"
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const actorId = String(req.auth_context?.actor_id || "").trim()
    if (!actorId) return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })

    const body = (req as unknown as { body?: { token?: unknown } }).body || {}
    const token = typeof body.token === "string" ? body.token : ""
    if (!token || token.length > 512) return res.status(400).json({ message: "Editör oturumu bulunamadı." })

    const query = req.scope.resolve("query")
    const result = await query.graph({
      entity: "user",
      fields: ["id", "email"],
      filters: { id: actorId },
      pagination: { take: 2 },
    })
    const users = result.data || []
    if (users.length !== 1 || !users[0]?.email) {
      return res.status(403).json({ message: "Mercury yönetici hesabı doğrulanamadı." })
    }
    const currentEmail = String(users[0].email).trim().toLowerCase()

    const authResponse = await fetch(POPITRY_CORE_API_URL + "/api/auth/me", {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        authorization: "Bearer " + token,
      },
      signal: AbortSignal.timeout(8_000),
    })
    if (authResponse.status === 401) return res.status(200).json({ success: true, alreadyExpired: true })
    if (!authResponse.ok) return res.status(502).json({ message: "Editör oturumu doğrulanamadı." })
    const authPayload = await authResponse.json()
    const editorEmail = String(authPayload?.user?.email || "").trim().toLowerCase()
    if (!editorEmail || editorEmail !== currentEmail) {
      return res.status(403).json({ message: "Yalnızca kendi Popitry editör oturumunu kapatabilirsin." })
    }

    const logout = await fetch(POPITRY_CORE_API_URL + "/api/auth/logout", {
      method: "POST",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(8_000),
    })
    if (!logout.ok) return res.status(502).json({ message: "Editör oturumu güvenli biçimde kapatılamadı." })
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error(
      "Popitry Mercury SSO revoke failed:",
      error instanceof Error ? error.message : "unknown error",
    )
    return res.status(502).json({ message: "Editör oturumu kapatılamadı." })
  }
}
