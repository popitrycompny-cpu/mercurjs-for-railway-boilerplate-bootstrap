import { createHash, createHmac, randomUUID } from "node:crypto"
import { isIP } from "node:net"
import { getPopitryDb } from "./popitry-db"
import { decryptIntegrationCredentials } from "./popitry-integration-secrets"

export type PopitryPaymentProvider = "iyzico" | "paytr" | "stripe-connect"
export type PaymentMode = "test" | "live"

export const PAYMENT_PROVIDER_SPECS: Record<PopitryPaymentProvider, {
  label: string
  credentialFields: Array<{ key: string; label: string; required: boolean }>
  adapterAvailable: boolean
  liveAvailable: boolean
  liveBlockReason: string | null
}> = {
  iyzico: {
    label: "iyzico",
    credentialFields: [
      { key: "apiKey", label: "API anahtarı", required: true },
      { key: "secretKey", label: "Gizli anahtar", required: true },
    ],
    adapterAvailable: true,
    liveAvailable: false,
    liveBlockReason: "Satıcı alt üye işyeri ve hakediş aktarımı doğrulanmadan canlı ödeme açılamaz.",
  },
  paytr: {
    label: "PayTR",
    credentialFields: [
      { key: "merchantId", label: "Mağaza numarası", required: true },
      { key: "merchantKey", label: "Mağaza anahtarı", required: true },
      { key: "merchantSalt", label: "Mağaza salt", required: true },
    ],
    adapterAvailable: true,
    liveAvailable: false,
    liveBlockReason: "Satıcı transferleri ve hakediş mutabakatı tamamlanmadan canlı ödeme açılamaz.",
  },
  "stripe-connect": {
    label: "Stripe Connect",
    credentialFields: [
      { key: "secretKey", label: "Secret API key", required: true },
      { key: "webhookSecret", label: "Platform webhook secret", required: true },
      { key: "connectedAccountsWebhookSecret", label: "Connected accounts webhook secret", required: true },
    ],
    // The existing Mercur 1.5.3 payout plugin reads startup environment options.
    // It must be replaced by a database-backed adapter before this can be enabled here.
    adapterAvailable: false,
    liveAvailable: false,
    liveBlockReason: "Stripe Connect için veritabanından çalışan dinamik payout adaptörü henüz hazır değil.",
  },
}

export function isPaymentProvider(value: string): value is PopitryPaymentProvider {
  return Object.prototype.hasOwnProperty.call(PAYMENT_PROVIDER_SPECS, value)
}

export function providerBaseUrl(provider: PopitryPaymentProvider, mode: PaymentMode): string {
  if (provider === "iyzico") {
    return mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com"
  }
  if (provider === "paytr") return "https://www.paytr.com"
  return "https://api.stripe.com"
}

export async function getEnabledPaymentProviderConfig(provider: PopitryPaymentProvider) {
  const db = getPopitryDb()
  const result = await db.query(
    `select provider, enabled, mode, base_url, credentials_ciphertext,
            credentials_iv, credentials_key_version, public_config, version
       from public.popitry_payment_provider_configs
      where provider = $1
      limit 1`,
    [provider],
  )
  const row = result.rows[0]
  if (!row || row.enabled !== true) {
    throw new Error(`Ödeme sağlayıcısı etkin değil: ${provider}`)
  }
  if (!row.credentials_ciphertext || !row.credentials_iv) {
    throw new Error(`Ödeme sağlayıcısı kimlik bilgileri eksik: ${provider}`)
  }
  const credentials = decryptIntegrationCredentials(
    String(row.credentials_ciphertext),
    String(row.credentials_iv),
  )
  const mode = String(row.mode) as PaymentMode
  if (mode === "live" && !PAYMENT_PROVIDER_SPECS[provider].liveAvailable) {
    throw new Error(PAYMENT_PROVIDER_SPECS[provider].liveBlockReason || "Canlı ödeme henüz güvenlik kontrolünden geçmedi.")
  }
  return {
    provider,
    mode,
    baseUrl: String(row.base_url || providerBaseUrl(provider, String(row.mode) as PaymentMode)),
    credentials,
    publicConfig: (row.public_config || {}) as Record<string, unknown>,
    version: Number(row.version || 1),
  }
}

function buildIyzicoAuthorization(apiKey: string, secretKey: string, path: string, body: string) {
  const randomKey = `${Date.now()}${randomUUID().replace(/-/g, "").slice(0, 12)}`
  const signature = createHmac("sha256", secretKey)
    .update(randomKey + path + body, "utf8")
    .digest("hex")
  const authorization = Buffer.from(
    `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`,
    "utf8",
  ).toString("base64")
  return { randomKey, authorization: `IYZWSv2 ${authorization}` }
}

async function testIyzico(mode: PaymentMode, credentials: Record<string, string>) {
  const apiKey = credentials.apiKey || ""
  const secretKey = credentials.secretKey || ""
  if (apiKey.length < 8 || secretKey.length < 8) {
    throw new Error("iyzico API anahtarı ve gizli anahtarı gerekli.")
  }
  const path = "/payment/iyzipos/checkoutform/auth/ecom/detail"
  const body = JSON.stringify({
    locale: "tr",
    conversationId: `popitry-config-test-${randomUUID()}`,
    token: "popitry-invalid-connection-test-token",
  })
  const { randomKey, authorization } = buildIyzicoAuthorization(apiKey, secretKey, path, body)
  const response = await fetch(providerBaseUrl("iyzico", mode) + path, {
    method: "POST",
    headers: {
      authorization,
      "x-iyzi-rnd": randomKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body,
    signal: AbortSignal.timeout(15000),
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  const message = `${String(payload.errorMessage || payload.message || "")} ${String(payload.errorCode || "")}`.trim()
  if (
    response.status === 401 ||
    response.status === 403 ||
    /invalid.?api.?key|invalid.?signature|authentication|unauthori[sz]ed|kimlik|imza/i.test(message)
  ) {
    throw new Error("iyzico kimlik bilgileri doğrulanamadı. Anahtarları ve test/canlı ortamını kontrol et.")
  }
  if (!/token.*(not found|invalid|bulunamadı)/i.test(message)) {
    throw new Error(`iyzico bağlantı testi doğrulanamadı (HTTP ${response.status}).`)
  }
  return {
    status: mode === "test" ? "sandbox_ready" as const : "connection_verified" as const,
    message: "iyzico API kimlik doğrulaması başarılı. Geçersiz test tokenı kullanıldı; ödeme veya tahsilat başlatılmadı.",
  }
}

function publicIp(value: string): string | null {
  const ip = value.trim().replace(/^::ffff:/, "")
  const version = isIP(ip)
  if (version === 4) {
    const parts = ip.split(".").map(Number)
    if (
      parts[0] === 10 ||
      parts[0] === 127 ||
      parts[0] === 0 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] >= 224
    ) return null
    return ip
  }
  if (version === 6 && !ip.startsWith("::") && !/^fc|^fd|^fe80|^::1$/i.test(ip)) return ip
  return null
}

async function testPaytr(
  mode: PaymentMode,
  credentials: Record<string, string>,
  requestIp: string,
) {
  const merchantId = credentials.merchantId || ""
  const merchantKey = credentials.merchantKey || ""
  const merchantSalt = credentials.merchantSalt || ""
  if (!merchantId || merchantKey.length < 8 || merchantSalt.length < 8) {
    throw new Error("PayTR mağaza numarası, mağaza anahtarı ve salt bilgileri gerekli.")
  }
  const ip = publicIp(requestIp)
  if (!ip) throw new Error("PayTR bağlantı testi için geçerli genel IP adresi alınamadı.")
  const backendUrl = (process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "")
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(backendUrl)) {
    throw new Error("PayTR testi için BACKEND_URL (HTTPS) yapılandırılmalı.")
  }

  const email = "integration-test@popitry.com"
  const merchantOid = `POPITRYTEST${Date.now()}`
  const paymentAmount = "100"
  const userBasket = Buffer.from(JSON.stringify([["Popitry bağlantı testi", "1.00", 1]])).toString("base64")
  const noInstallment = "1"
  const maxInstallment = "0"
  const currency = "TL"
  const testMode = mode === "test" ? "1" : "0"
  const hashString =
    merchantId + ip + merchantOid + email + paymentAmount + userBasket +
    noInstallment + maxInstallment + currency + testMode
  const paytrToken = createHmac("sha256", merchantKey)
    .update(hashString + merchantSalt, "utf8")
    .digest("base64")
  const form = new URLSearchParams({
    merchant_id: merchantId,
    user_ip: ip,
    merchant_oid: merchantOid,
    email,
    payment_amount: paymentAmount,
    paytr_token: paytrToken,
    user_basket: userBasket,
    debug_on: "0",
    no_installment: noInstallment,
    max_installment: maxInstallment,
    user_name: "Popitry Test",
    user_address: "Türkiye",
    user_phone: "5555555555",
    merchant_ok_url: backendUrl + "/health",
    merchant_fail_url: backendUrl + "/health",
    timeout_limit: "30",
    currency,
    test_mode: testMode,
    lang: "tr",
  })
  const response = await fetch("https://www.paytr.com/odeme/api/get-token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
    signal: AbortSignal.timeout(20000),
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok || payload.status !== "success" || !payload.token) {
    const reason = String(payload.reason || payload.message || `HTTP ${response.status}`)
    throw new Error("PayTR bağlantı testi başarısız: " + reason.slice(0, 240))
  }
  return {
    status: mode === "test" ? "sandbox_ready" as const : "verified" as const,
    message: "PayTR API doğrulandı. Sentetik test siparişi için iframe tokenı üretildi ve imha edildi; tahsilat yapılmadı.",
  }
}

export async function testPaymentProvider(
  provider: PopitryPaymentProvider,
  mode: PaymentMode,
  credentials: Record<string, string>,
  requestIp: string,
) {
  if (provider === "iyzico") return testIyzico(mode, credentials)
  if (provider === "paytr") return testPaytr(mode, credentials, requestIp)
  throw new Error("Stripe Connect için veritabanından çalışan ödeme adaptörü henüz hazır değil.")
}

export async function recordPaymentProviderEvent(
  provider: PopitryPaymentProvider,
  eventKey: string,
  paymentSessionId: string,
  eventType: string,
  status: "verified" | "rejected",
  canonicalPayload: string,
) {
  const payloadHash = createHash("sha256").update(canonicalPayload, "utf8").digest("hex")
  const db = getPopitryDb()
  const result = await db.query(
    `insert into public.popitry_payment_provider_events
       (provider, event_key, payment_session_id, event_type, status, payload_hash)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (provider, event_key) do update
       set status = excluded.status
       where public.popitry_payment_provider_events.payload_hash = excluded.payload_hash
     returning id`,
    [provider, eventKey, paymentSessionId, eventType, status, payloadHash],
  )
  if (!result.rows.length) {
    throw new Error("Aynı sağlayıcı olay anahtarı farklı bir içerikle tekrarlandı; olay reddedildi.")
  }
  return result.rows[0]
}

export async function getPaymentProviderEventStatus(
  provider: PopitryPaymentProvider,
  eventKey: string,
  paymentSessionId: string,
): Promise<string | null> {
  const db = getPopitryDb()
  const result = await db.query(
    `select status
       from public.popitry_payment_provider_events
      where provider = $1
        and event_key = $2
        and payment_session_id = $3
      limit 1`,
    [provider, eventKey, paymentSessionId],
  )
  return result.rows[0]?.status ? String(result.rows[0].status) : null
}

export async function hasVerifiedPaymentProviderEvent(
  provider: PopitryPaymentProvider,
  eventKey: string,
  paymentSessionId: string,
) {
  return (await getPaymentProviderEventStatus(provider, eventKey, paymentSessionId)) === "verified"
}
