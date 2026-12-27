import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../../lib/popitry-db"
import { requirePaymentAdmin } from "../../../../../lib/popitry-payment-access"
import { decryptIntegrationCredentials } from "../../../../../lib/popitry-integration-secrets"
import {
  PAYMENT_PROVIDER_SPECS,
  testPaymentProvider,
  type PaymentMode,
  type PopitryPaymentProvider,
} from "../../../../../lib/popitry-payment-provider-config"

function safeMessage(value: unknown) {
  const message = String(value || "Sağlayıcı testi başarısız.")
  return message
    .replace(/(apiKey|secretKey|merchantKey|merchantSalt|Authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[gizlendi]")
    .slice(0, 500)
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const access = await requirePaymentAdmin(req)
  if ("status" in access) return res.status(access.status).json({ message: access.message })
  const actor = access.actorId

  const body = (req.body || {}) as Record<string, unknown>
  const provider = String(body.provider || "") as PopitryPaymentProvider
  if (!["iyzico", "paytr", "stripe-connect"].includes(provider)) {
    return res.status(400).json({ message: "Desteklenmeyen ödeme sağlayıcısı." })
  }
  if (provider === "stripe-connect") {
    return res.status(409).json({
      message: "Stripe Connect'in mevcut Mercur 1.5.3 payout eklentisi anahtarları başlangıç ortamından okuyor. Dinamik Mercury Admin bağlantısı tamamlanmadan bu ayar etkinleştirilemez.",
      code: "DYNAMIC_ADAPTER_NOT_READY",
    })
  }

  const db = getPopitryDb()
  try {
    const found = await db.query(
      `select mode, credentials_ciphertext, credentials_iv, last_tested_at
         from public.popitry_payment_provider_configs
        where provider = $1
        limit 1`,
      [provider],
    )
    const row = found.rows[0]
    if (!row?.credentials_ciphertext || !row?.credentials_iv) {
      return res.status(404).json({ message: "Önce sağlayıcı API bilgilerini kaydet." })
    }
    if (row.last_tested_at && Date.now() - new Date(row.last_tested_at).getTime() < 15_000) {
      return res.status(429).json({ message: "Güvenlik için bağlantı testi arasında 15 saniye bekle." })
    }

    const credentials = decryptIntegrationCredentials(
      String(row.credentials_ciphertext),
      String(row.credentials_iv),
    )
    const mode = String(row.mode || "test") as PaymentMode
    if (mode === "live" && !PAYMENT_PROVIDER_SPECS[provider].liveAvailable) {
      return res.status(409).json({
        message: PAYMENT_PROVIDER_SPECS[provider].liveBlockReason || "Canlı sağlayıcı testi henüz güvenlik kontrolünden geçmedi.",
        code: "LIVE_PROVIDER_TEST_BLOCKED",
      })
    }
    const forwardedHeader = req.headers["x-forwarded-for"]
    const forwarded = (Array.isArray(forwardedHeader) ? forwardedHeader[0] : String(forwardedHeader || ""))
      .split(",")[0]
      .trim()
    const requestIp = forwarded || String(req.ip || "")

    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, enabled, credential_changed, request_id)
       values ($1, $2, 'test_started', $3, false, false, $4)`,
      [provider, actor, mode, String(req.headers["x-request-id"] || "").slice(0, 128) || null],
    )

    const result = await testPaymentProvider(provider, mode, credentials, requestIp)
    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = $2,
              last_test_message = $3,
              last_tested_at = now(),
              updated_at = now(),
              version = version + 1
        where provider = $1`,
      [provider, result.status, result.message],
    )
    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, enabled, credential_changed, request_id)
       values ($1, $2, 'test_succeeded', $3, false, false, $4)`,
      [provider, actor, mode, String(req.headers["x-request-id"] || "").slice(0, 128) || null],
    )

    // Never return checkout tokens, iframe URLs, provider credentials, or signed payloads.
    return res.status(200).json({ status: result.status, message: result.message })
  } catch (error) {
    const message = safeMessage(error instanceof Error ? error.message : "Sağlayıcı testi başarısız.")
    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = 'failed',
              last_test_message = $2,
              last_tested_at = now(),
              updated_at = now(),
              version = version + 1
        where provider = $1`,
      [provider, message],
    ).catch(() => undefined)
    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, credential_changed)
       values ($1, $2, 'test_failed', false)`,
      [provider, actor],
    ).catch(() => undefined)
    console.error("Popitry payment provider test failed:", message)
    return res.status(400).json({ status: "failed", message })
  }
}
