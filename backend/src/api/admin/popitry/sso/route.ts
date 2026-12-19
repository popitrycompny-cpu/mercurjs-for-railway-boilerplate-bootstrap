import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createPrivateKey, randomUUID, sign as signJwt } from "node:crypto"

const ADMINIUM_FUNCTION_URL =
  "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api"
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"

function base64Url(value: Buffer | string) {
  return Buffer.from(value).toString("base64url")
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    // The /admin route namespace is protected by Medusa's authenticated admin middleware.
    // Never accept the identity email from the request body.
    const authContext = (req as unknown as {
      auth_context?: { actor_id?: string }
    }).auth_context
    const actorId = String(authContext?.actor_id || "").trim()
    if (!actorId) {
      return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
    }

    const query = req.scope.resolve("query")
    const result = await query.graph({
      entity: "user",
      fields: ["id", "email"],
      filters: { id: actorId },
      pagination: { take: 2 },
    })
    const users = result.data || []
    if (users.length !== 1 || !users[0]?.email) {
      return res.status(403).json({
        message: "Mercury hesabının doğrulanmış e-posta bilgisi bulunamadı.",
      })
    }

    const email = String(users[0].email).trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(403).json({ message: "Mercury hesap e-postası geçersiz." })
    }

    const privateKeyEncoded = process.env.POPITRY_MERCURY_SSO_PRIVATE_KEY_B64 || ""
    if (!privateKeyEncoded) {
      return res.status(503).json({ message: "Güvenli yönetici bağlantısı henüz yapılandırılmadı." })
    }

    const now = Math.floor(Date.now() / 1000)
    const header = base64Url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }))
    const claims = base64Url(JSON.stringify({
      iss: "popitry-mercur-api",
      aud: "popitry-adminium-sso",
      sub: actorId,
      email,
      iat: now,
      exp: now + 60,
      jti: randomUUID(),
    }))
    const signingInput = header + "." + claims
    const privateKey = createPrivateKey({
      key: Buffer.from(privateKeyEncoded, "base64url"),
      format: "der",
      type: "pkcs8",
    })
    const signature = signJwt(null, Buffer.from(signingInput), privateKey)
    const token = signingInput + "." + base64Url(signature)

    const upstream = await fetch(ADMINIUM_FUNCTION_URL + "/api/auth/mercury-sso", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(10_000),
    })

    const payload = await upstream.json().catch(() => ({
      message: "Popitry yönetici oturumu yanıtı okunamadı.",
    }))
    return res.status(upstream.status).json(payload)
  } catch (error) {
    console.error(
      "Popitry Mercury SSO exchange failed:",
      error instanceof Error ? error.message : "unknown error",
    )
    return res.status(502).json({
      message: "Popitry yönetici bağlantısı şu anda tamamlanamıyor.",
    })
  }
}
