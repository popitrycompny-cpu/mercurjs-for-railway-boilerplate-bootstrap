import { createPrivateKey, randomBytes, sign } from "node:crypto"
import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

const DEFAULT_SUPABASE_URL = "https://xakkmdhjsfajsgqbeqdt.supabase.co"
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"
const SSO_ISSUER = "popitry-mercur-api"
const SSO_AUDIENCE = "popitry-adminium-sso"
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex")

function base64Url(value: Buffer | string): string {
  return Buffer.from(value).toString("base64url")
}

function loadSigningKey() {
  const encoded = String(process.env.POPITRY_MERCURY_SSO_PRIVATE_KEY_B64 || "").trim()
  if (!encoded) throw new Error("Mercury SSO signing key is not configured.")

  if (encoded.includes("-----BEGIN PRIVATE KEY-----")) {
    return createPrivateKey(encoded)
  }

  const raw = Buffer.from(encoded, "base64")
  const decodedText = raw.toString("utf8")
  if (decodedText.includes("-----BEGIN PRIVATE KEY-----")) {
    return createPrivateKey(decodedText)
  }
  if (raw.length === 32) {
    return createPrivateKey({
      key: Buffer.concat([ED25519_PKCS8_PREFIX, raw]),
      format: "der",
      type: "pkcs8",
    })
  }
  return createPrivateKey({ key: raw, format: "der", type: "pkcs8" })
}

function createSsoToken(actorId: string, email: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }))
  const claims = base64Url(JSON.stringify({
    iss: SSO_ISSUER,
    aud: SSO_AUDIENCE,
    sub: actorId,
    email: email.trim().toLowerCase(),
    jti: randomBytes(24).toString("base64url"),
    iat: now,
    exp: now + 60,
  }))
  const signingInput = header + "." + claims
  const signature = sign(null, Buffer.from(signingInput), loadSigningKey())
  return signingInput + "." + base64Url(signature)
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const actorId = String(req.auth_context?.actor_id || "").trim()
  if (!actorId) {
    return res.status(401).json({ message: "MercurJS yönetici oturumu gerekli." })
  }

  try {
    const userService = req.scope.resolve(Modules.USER) as {
      retrieveUser: (id: string) => Promise<{ id: string; email?: string | null }>
    }
    const user = await userService.retrieveUser(actorId)
    const email = String(user.email || "").trim().toLowerCase()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(403).json({ message: "MercurJS yönetici hesabında geçerli bir e-posta bulunamadı." })
    }

    const token = createSsoToken(actorId, email)
    const supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "")
    const publishableKey =
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      DEFAULT_SUPABASE_PUBLISHABLE_KEY

    const upstream = await fetch(
      supabaseUrl + "/functions/v1/adminium-api/api/auth/mercury-sso",
      {
        method: "POST",
        headers: {
          apikey: publishableKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ token }),
        signal: AbortSignal.timeout(10_000),
      },
    )
    const payload = await upstream.json().catch(() => ({})) as Record<string, unknown>
    if (!upstream.ok) {
      return res.status(upstream.status >= 500 ? 503 : upstream.status).json({
        message: typeof payload.message === "string"
          ? payload.message
          : "Popitry yönetici oturumu doğrulanamadı.",
      })
    }

    res.setHeader("Cache-Control", "no-store")
    return res.status(200).json({
      token: typeof payload.token === "string" ? payload.token : undefined,
      requires2FA: payload.requires2FA === true,
      tempToken: typeof payload.tempToken === "string" ? payload.tempToken : undefined,
      message: typeof payload.message === "string" ? payload.message : undefined,
      expiresIn: typeof payload.expiresIn === "number" ? payload.expiresIn : undefined,
    })
  } catch (error) {
    console.error(
      "Popitry Mercury SSO exchange failed:",
      error instanceof Error ? error.message : "unknown",
    )
    return res.status(503).json({ message: "Güvenli Popitry bağlantısı şu anda kurulamıyor." })
  }
}
