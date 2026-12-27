import { createHmac, timingSafeEqual } from "node:crypto"
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../../lib/popitry-db"
import { decryptIntegrationCredentials } from "../../../../../lib/popitry-integration-secrets"

function verifyStripeSignature(rawBody: Buffer, header: string, secret: string) {
  const parts = header.split(",").map((part) => part.trim())
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2)
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3))
  if (!timestamp || !signatures.length) return false
  const timestampNumber = Number(timestamp)
  if (!Number.isFinite(timestampNumber) || Math.abs(Date.now() / 1000 - timestampNumber) > 300) return false

  const expected = createHmac("sha256", secret)
    .update(timestamp + "." + rawBody.toString("utf8"))
    .digest("hex")
  const expectedBytes = Buffer.from(expected)
  return signatures.some((signature) => {
    const receivedBytes = Buffer.from(signature)
    return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes)
  })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const rawBodyValue = (req as MedusaRequest & { rawBody?: Buffer | string }).rawBody
  const rawBody = Buffer.isBuffer(rawBodyValue)
    ? rawBodyValue
    : typeof rawBodyValue === "string"
      ? Buffer.from(rawBodyValue, "utf8")
      : null
  const signatureHeader = String(req.headers["stripe-signature"] || "")
  if (!rawBody || !signatureHeader) {
    return res.status(400).json({ message: "Stripe webhook raw body or signature header is missing." })
  }

  const db = getPopitryDb()
  try {
    const event = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>
    const mode = Boolean(event.livemode) ? "live" : "test"
    const result = await db.query(
      `select mode, credentials_ciphertext, credentials_iv
         from public.popitry_payment_provider_configs
        where provider = 'stripe-connect' and mode = $1 limit 1`,
      [mode],
    )
    const config = result.rows[0]
    if (!config?.credentials_ciphertext || !config?.credentials_iv) {
      return res.status(404).json({ message: "Stripe Connect is not configured for this mode." })
    }
    const credentials = decryptIntegrationCredentials(String(config.credentials_ciphertext), String(config.credentials_iv))
    if (!verifyStripeSignature(rawBody, signatureHeader, credentials.webhookSecret)) {
      return res.status(401).json({ message: "Stripe webhook signature is invalid." })
    }

    const expectedLiveMode = String(config.mode) === "live"
    if (Boolean(event.livemode) !== expectedLiveMode) {
      return res.status(409).json({ message: "Stripe event mode does not match the configured provider mode." })
    }

    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = 'webhook_verified',
              last_test_message = $2,
              last_tested_at = now(),
              updated_at = now(),
              version = version + 1
        where provider = 'stripe-connect' and mode = $1`,
      [mode, String(event.type || "stripe.event").slice(0, 120) + " webhook imzası doğrulandı."],
    )
    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, enabled, credential_changed)
       select provider, 'provider:webhook', 'test_succeeded', mode, enabled, false
         from public.popitry_payment_provider_configs
        where provider = 'stripe-connect' and mode = $1`,
      [mode],
    )
    return res.status(200).json({ received: true })
  } catch (error) {
    console.error("Stripe payment provider test webhook failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({ message: "Stripe webhook could not be processed." })
  }
}
