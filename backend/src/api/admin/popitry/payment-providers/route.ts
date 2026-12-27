import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"
import { encryptIntegrationCredentials, hasIntegrationEncryptionKey } from "../../../../lib/popitry-integration-secrets"
import { PAYMENT_PROVIDER_SPECS } from "../../../../lib/popitry-payment-provider-config"

const PROVIDERS = {
  iyzico: {
    name: "iyzico",
    requiredCredentials: ["apiKey", "secretKey"],
  },
  paytr: {
    name: "PayTR",
    requiredCredentials: ["merchantId", "merchantKey", "merchantSalt"],
  },
  "stripe-connect": {
    name: "Stripe Connect",
    requiredCredentials: ["secretKey", "webhookSecret", "connectedAccountsWebhookSecret"],
  },
} as const

type ProviderKey = keyof typeof PROVIDERS

function actorId(req: AuthenticatedMedusaRequest): string {
  return String(req.auth_context?.actor_id || "").trim()
}

function safeProvider(row: Record<string, unknown>) {
  return {
    provider: String(row.provider),
    name: PROVIDERS[String(row.provider) as ProviderKey]?.name || String(row.provider),
    enabled: row.enabled === true,
    mode: String(row.mode || "test"),
    baseUrl: row.base_url ? String(row.base_url) : null,
    publicConfig: row.public_config && typeof row.public_config === "object" ? row.public_config : {},
    hasSecret: Boolean(row.credentials_ciphertext && row.credentials_iv),
    lastTestStatus: row.last_test_status ? String(row.last_test_status) : "not_tested",
    lastTestMessage: row.last_test_message ? String(row.last_test_message) : null,
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    version: Number(row.version || 1),
    adapterAvailable: PAYMENT_PROVIDER_SPECS[String(row.provider) as ProviderKey]?.adapterAvailable === true,
    credentialFields: PAYMENT_PROVIDER_SPECS[String(row.provider) as ProviderKey]?.credentialFields || [],
    liveAvailable: PAYMENT_PROVIDER_SPECS[String(row.provider) as ProviderKey]?.liveAvailable === true,
    liveBlockReason: PAYMENT_PROVIDER_SPECS[String(row.provider) as ProviderKey]?.liveBlockReason || null,
    webhookUrl: String(row.provider) === "iyzico"
      ? ((process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\\/+$/, "") + "/hooks/iyzico")
      : String(row.provider) === "paytr"
        ? ((process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\\/+$/, "") + "/hooks/payment/paytr_popitry")
        : null,
  }
}

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!actorId(req)) return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  try {
    const db = getPopitryDb()
    const result = await db.query(
      `select provider, enabled, mode, base_url, public_config,
              credentials_ciphertext, credentials_iv,
              last_test_status, last_test_message, last_tested_at, version
         from public.popitry_payment_provider_configs
        order by provider asc`,
    )
    const stored = new Map(result.rows.map((row) => [String(row.provider), row]))
    const providers = Object.entries(PROVIDERS).map(([provider, meta]) => {
      const row = stored.get(provider)
      return row
        ? safeProvider(row)
        : {
            provider,
            name: meta.name,
            enabled: false,
            mode: "test",
            baseUrl: null,
            publicConfig: {},
            hasSecret: false,
            lastTestStatus: "not_tested",
            lastTestMessage: null,
            lastTestedAt: null,
            version: 0,
            adapterAvailable: PAYMENT_PROVIDER_SPECS[provider as ProviderKey]?.adapterAvailable === true,
            credentialFields: PAYMENT_PROVIDER_SPECS[provider as ProviderKey]?.credentialFields || [],
            liveAvailable: PAYMENT_PROVIDER_SPECS[provider as ProviderKey]?.liveAvailable === true,
            liveBlockReason: PAYMENT_PROVIDER_SPECS[provider as ProviderKey]?.liveBlockReason || null,
            webhookUrl: provider === "iyzico"
              ? ((process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\\/+$/, "") + "/hooks/iyzico")
              : provider === "paytr"
                ? ((process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\\/+$/, "") + "/hooks/payment/paytr_popitry")
                : null,
          }
    })
    return res.status(200).json({ providers })
  } catch (error) {
    console.error("Popitry payment settings read failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({ message: "Ödeme sağlayıcı ayarları okunamadı. Veritabanı bağlantısını ve migration durumunu kontrol et." })
  }
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const actor = actorId(req)
  if (!actor) return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })

  const body = (req.body || {}) as Record<string, unknown>
  const provider = String(body.provider || "") as ProviderKey
  const meta = PROVIDERS[provider]
  if (!meta) return res.status(400).json({ message: "Desteklenmeyen ödeme sağlayıcısı." })

  const mode = String(body.mode || "test")
  if (mode !== "test" && mode !== "live") {
    return res.status(400).json({ message: "Ödeme modu test veya live olmalıdır." })
  }

  const enabled = body.enabled === true
  const credentialsInput = body.credentials && typeof body.credentials === "object" && !Array.isArray(body.credentials)
    ? body.credentials as Record<string, unknown>
    : {}
  const credentials = Object.fromEntries(
    Object.entries(credentialsInput).map(([key, value]) => [key, String(value ?? "").trim()]),
  )
  if (Object.values(credentials).some((value) => value.length > 4096)) {
    return res.status(400).json({ message: "Kimlik bilgisi alanı çok uzun." })
  }

  try {
    const db = getPopitryDb()
    const existingResult = await db.query(
      `select id, credentials_ciphertext, credentials_iv, last_test_status, version
         from public.popitry_payment_provider_configs
        where provider = $1
        limit 1`,
      [provider],
    )
    const existing = existingResult.rows[0]
    const hasExistingSecret = Boolean(existing?.credentials_ciphertext && existing?.credentials_iv)
    const suppliedCredentials = Object.values(credentials).some(Boolean)

    if (!hasExistingSecret && !suppliedCredentials) {
      return res.status(400).json({ message: "İlk kayıt için sağlayıcının zorunlu API bilgilerini gir." })
    }
    if (suppliedCredentials) {
      const missing = meta.requiredCredentials.filter((key) => !credentials[key])
      if (missing.length) {
        return res.status(400).json({ message: `Eksik kimlik bilgileri: ${missing.join(", ")}` })
      }
      if (!hasIntegrationEncryptionKey()) {
        return res.status(503).json({ message: "Gizli anahtar kasası yapılandırılmamış. POPITRY_INTEGRATION_ENCRYPTION_KEY sunucuya eklenmeli." })
      }
    }

    const providerSpec = PAYMENT_PROVIDER_SPECS[provider]
    if (enabled && !providerSpec.adapterAvailable) {
      return res.status(409).json({ message: "Bu sağlayıcının dinamik Mercury ödeme adaptörü henüz hazır değil. Ayarlar kaydedilebilir ancak checkout için etkinleştirilemez." })
    }
    if (enabled && mode === "live" && !providerSpec.liveAvailable) {
      return res.status(409).json({ message: providerSpec.liveBlockReason || "Canlı ödeme henüz güvenlik kontrolünden geçmedi." })
    }
    const acceptedTestStatuses = mode === "test"
      ? ["sandbox_ready", "connection_verified", "test_payment_verified"]
      : ["connection_verified", "test_payment_verified"]
    if (enabled && (!acceptedTestStatuses.includes(String(existing?.last_test_status || "")) || suppliedCredentials || mode !== String(existing?.mode || ""))) {
      return res.status(409).json({ message: "Sağlayıcıyı etkinleştirmeden önce aynı mod ve kayıtlı kimlik bilgileriyle bağlantı testi başarılı olmalı. Önce kaydet, sonra test et, en son etkinleştir." })
    }

    const encrypted = suppliedCredentials ? encryptIntegrationCredentials(credentials) : null
    const baseUrl = provider === "iyzico"
      ? (mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com")
      : provider === "paytr"
        ? "https://www.paytr.com"
        : "https://api.stripe.com"

    const publicConfig = body.publicConfig && typeof body.publicConfig === "object" && !Array.isArray(body.publicConfig)
      ? JSON.stringify(body.publicConfig)
      : "{}"

    const result = await db.query(
      `insert into public.popitry_payment_provider_configs
        (provider, enabled, mode, base_url, credentials_ciphertext, credentials_iv,
         public_config, last_test_status, last_test_message, last_tested_at,
         created_by, updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, 'not_tested', null, null, $8, $8, 1)
       on conflict (provider) do update set
         enabled = case
           when excluded.credentials_ciphertext is not null or excluded.mode <> popitry_payment_provider_configs.mode then false
           else excluded.enabled
         end,
         mode = excluded.mode,
         base_url = excluded.base_url,
         credentials_ciphertext = coalesce(excluded.credentials_ciphertext, popitry_payment_provider_configs.credentials_ciphertext),
         credentials_iv = coalesce(excluded.credentials_iv, popitry_payment_provider_configs.credentials_iv),
         public_config = excluded.public_config,
         last_test_status = case
           when excluded.credentials_ciphertext is not null or excluded.mode <> popitry_payment_provider_configs.mode
             then 'not_tested'
           else popitry_payment_provider_configs.last_test_status
         end,
         last_test_message = case
           when excluded.credentials_ciphertext is not null or excluded.mode <> popitry_payment_provider_configs.mode
             then null
           else popitry_payment_provider_configs.last_test_message
         end,
         last_tested_at = case
           when excluded.credentials_ciphertext is not null or excluded.mode <> popitry_payment_provider_configs.mode
             then null
           else popitry_payment_provider_configs.last_tested_at
         end,
         updated_by = excluded.updated_by,
         updated_at = now(),
         version = popitry_payment_provider_configs.version + 1
       returning provider, enabled, mode, base_url, public_config,
                 credentials_ciphertext, credentials_iv,
                 last_test_status, last_test_message, last_tested_at, version`,
      [
        provider,
        enabled,
        mode,
        baseUrl,
        encrypted?.ciphertext || null,
        encrypted?.iv || null,
        publicConfig,
        actor,
      ],
    )

    const saved = result.rows[0]
    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, enabled, credential_changed, request_id)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        provider,
        actor,
        existing ? (enabled ? "enabled" : "disabled") : "created",
        mode,
        enabled,
        Boolean(encrypted),
        String(req.headers["x-request-id"] || "").slice(0, 128) || null,
      ],
    )
    return res.status(200).json({ provider: safeProvider(saved), message: "Ödeme sağlayıcısı ayarları güvenli biçimde kaydedildi." })
  } catch (error) {
    console.error("Popitry payment settings save failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({ message: "Ödeme sağlayıcısı kaydedilemedi. Şema migration'ı, veritabanı bağlantısı ve şifreleme anahtarını kontrol et." })
  }
}
