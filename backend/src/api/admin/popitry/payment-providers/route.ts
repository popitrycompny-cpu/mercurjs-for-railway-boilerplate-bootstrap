import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"
import { integrationVaultReady, loadIntegrationCredentials, storeIntegrationCredentials } from "../../../../lib/popitry-integration-secrets"

const PROVIDERS = {
  iyzico: { name: "iyzico", medusaProviderId: "pp_iyzico_iyzico", requiredCredentials: ["apiKey", "secretKey"] },
  paytr: { name: "PayTR", medusaProviderId: "pp_paytr_paytr", requiredCredentials: ["merchantId", "merchantKey", "merchantSalt"] },
  "stripe": { name: "Stripe", medusaProviderId: "pp_stripe_stripe", requiredCredentials: ["secretKey", "publishableKey", "webhookSecret"] },
} as const

type ProviderKey = keyof typeof PROVIDERS
type Mode = "test" | "live"

function actorId(req: AuthenticatedMedusaRequest): string {
  return String(req.auth_context?.actor_id || "").trim()
}

function safeProvider(row: Record<string, unknown>) {
  return {
    provider: String(row.provider),
    name: PROVIDERS[String(row.provider) as ProviderKey]?.name || String(row.provider),
    medusaProviderId: PROVIDERS[String(row.provider) as ProviderKey]?.medusaProviderId || "",
    enabled: row.enabled === true,
    mode: String(row.mode || "test"),
    baseUrl: row.base_url ? String(row.base_url) : null,
    publicConfig: row.public_config && typeof row.public_config === "object" ? row.public_config : {},
    hasSecret: Boolean(row.credentials_ciphertext && row.credentials_iv),
    storefrontSupported: row.provider === "iyzico",
    lastTestStatus: row.last_test_status ? String(row.last_test_status) : "not_tested",
    lastTestMessage: row.last_test_message ? String(row.last_test_message) : null,
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    version: Number(row.version || 1),
  }
}

function defaultProvider(provider: ProviderKey, mode: Mode) {
  return {
    provider,
    name: PROVIDERS[provider].name,
    medusaProviderId: PROVIDERS[provider].medusaProviderId,
    enabled: false,
    mode,
    baseUrl: null,
    publicConfig: {},
    hasSecret: false,
    lastTestStatus: "not_tested",
    lastTestMessage: null,
    lastTestedAt: null,
    version: 0,
  }
}

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!actorId(req)) return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  try {
    const db = getPopitryDb()
    const result = await db.query(
      `select provider, enabled, mode, base_url, public_config,
              credentials_ciphertext, credentials_iv, credentials_key_version,
              last_test_status, last_test_message, last_tested_at, version
         from public.popitry_payment_provider_configs
        order by provider asc, mode asc`,
    )
    const stored = new Map<string, Record<string, unknown>>()
    for (const row of result.rows as Array<Record<string, unknown>>) {
      stored.set(String(row.provider) + ":" + String(row.mode), row)
    }
    const providers = (Object.keys(PROVIDERS) as ProviderKey[]).flatMap((provider) =>
      (["test", "live"] as Mode[]).map((mode) => {
        const row = stored.get(provider + ":" + mode)
        return row ? safeProvider(row) : defaultProvider(provider, mode)
      }),
    )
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

  const mode = String(body.mode || "test") as Mode
  if (mode !== "test" && mode !== "live") {
    return res.status(400).json({ message: "Ödeme modu test veya live olmalıdır." })
  }

  const enabled = body.enabled === true
  if (enabled && provider !== "iyzico") {
    return res.status(409).json({
      message: "Bu sağlayıcının müşteri ödeme akışı henüz etkinleştirilmedi. Ayarları kaydedebilir ve bağlantıyı test edebilirsiniz; canlı kasada yalnızca doğrulanmış iyzico etkinleştirilebilir.",
    })
  }
  const credentialsInput = body.credentials && typeof body.credentials === "object" && !Array.isArray(body.credentials)
    ? body.credentials as Record<string, unknown>
    : {}
  const credentials: Record<string, string> = {}
  for (const [key, value] of Object.entries(credentialsInput)) {
    const normalized = String(value ?? "").trim()
    if (normalized) credentials[key] = normalized
  }
  if (Object.values(credentials).some((value) => value.length > 4096)) {
    return res.status(400).json({ message: "Kimlik bilgisi alanı çok uzun." })
  }

  const db = getPopitryDb()
  const client = await db.connect()
  try {
    await client.query("begin")
    const existingResult = await client.query(
      `select id, mode, credentials_ciphertext, credentials_iv, credentials_key_version, last_test_status, version
         from public.popitry_payment_provider_configs
        where provider = $1 and mode = $2
        limit 1
        for update`,
      [provider, mode],
    )
    const existing = existingResult.rows[0]
    const hasExistingSecret = Boolean(existing?.credentials_ciphertext && existing?.credentials_iv)
    const suppliedCredentials = Object.values(credentials).some(Boolean)

    if (!hasExistingSecret && !suppliedCredentials) {
      await client.query("rollback")
      return res.status(400).json({ message: "Bu mod için ilk kayıtta sağlayıcının zorunlu API bilgilerini gir." })
    }
    let mergedCredentials: Record<string, string> = {}
    if (suppliedCredentials) {
      if (!(await integrationVaultReady(client))) {
        await client.query("rollback")
        return res.status(503).json({ message: "Supabase Vault erişilebilir değil; ödeme kimlik bilgileri güvenli biçimde saklanamıyor." })
      }
      const existingCredentials = hasExistingSecret
        ? await loadIntegrationCredentials(
            client,
            String(existing.credentials_ciphertext),
            String(existing.credentials_iv),
            Number(existing.credentials_key_version || 1),
          )
        : {}
      mergedCredentials = { ...existingCredentials, ...credentials }
      const missing = meta.requiredCredentials.filter((key) => !mergedCredentials[key])
      if (missing.length) {
        await client.query("rollback")
        return res.status(400).json({ message: `Eksik kimlik bilgileri: ${missing.join(", ")}` })
      }
    }

    const allowedTestStatuses = mode === "live"
      ? (provider === "stripe" ? ["webhook_verified"] : ["test_payment_verified"])
      : ["connection_verified", "test_payment_verified", "webhook_verified"]
    if (enabled && (!allowedTestStatuses.includes(String(existing?.last_test_status || "")) || suppliedCredentials)) {
      await client.query("rollback")
      return res.status(409).json({
        message: mode === "live" && provider !== "stripe"
          ? "Canlı sağlayıcıyı etkinleştirmeden önce bu canlı kimlik bilgileriyle 1,00 TL test ödemesi tamamlanmalı."
          : mode === "live"
            ? "Stripe Connect canlı modunu etkinleştirmeden önce canlı Stripe webhook imzası doğrulanmalı."
            : "Sağlayıcıyı etkinleştirmeden önce bu modun kayıtlı kimlik bilgileriyle bağlantı testi başarılı olmalı.",
      })
    }

    const stored = suppliedCredentials
      ? await storeIntegrationCredentials(client, provider, mode, mergedCredentials, existing)
      : null
    const baseUrl = provider === "iyzico"
      ? (mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com")
      : provider === "paytr"
        ? "https://www.paytr.com"
        : "https://api.stripe.com"

    if (enabled) {
      await client.query(
        `update public.popitry_payment_provider_configs
            set enabled = false, updated_at = now(), version = version + 1
          where provider = $1 and mode <> $2 and enabled = true`,
        [provider, mode],
      )
    }

    const savedResult = await client.query(
      `insert into public.popitry_payment_provider_configs
        (provider, enabled, mode, base_url, credentials_ciphertext, credentials_iv, credentials_key_version,
         public_config, last_test_status, last_test_message, last_tested_at,
         created_by, updated_by, version)
       values ($1, $2, $3, $4, $5, $6, $7, '{}'::jsonb, 'not_tested', null, null, $8, $8, 1)
       on conflict (provider, mode) do update set
         enabled = case when excluded.credentials_ciphertext is not null then false else excluded.enabled end,
         base_url = excluded.base_url,
         credentials_ciphertext = coalesce(excluded.credentials_ciphertext, popitry_payment_provider_configs.credentials_ciphertext),
         credentials_iv = coalesce(excluded.credentials_iv, popitry_payment_provider_configs.credentials_iv),
         credentials_key_version = coalesce(excluded.credentials_key_version, popitry_payment_provider_configs.credentials_key_version),
         last_test_status = case when excluded.credentials_ciphertext is not null then 'not_tested' else popitry_payment_provider_configs.last_test_status end,
         last_test_message = case when excluded.credentials_ciphertext is not null then null else popitry_payment_provider_configs.last_test_message end,
         last_tested_at = case when excluded.credentials_ciphertext is not null then null else popitry_payment_provider_configs.last_tested_at end,
         updated_by = excluded.updated_by,
         updated_at = now(),
         version = popitry_payment_provider_configs.version + 1
       returning provider, enabled, mode, base_url, public_config,
                 credentials_ciphertext, credentials_iv, credentials_key_version,
                 last_test_status, last_test_message, last_tested_at, version`,
      [provider, enabled, mode, baseUrl, stored?.ciphertext || null, stored?.iv || null, stored?.keyVersion || null, actor],
    )
    const saved = savedResult.rows[0]
    await client.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, enabled, credential_changed, request_id)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        provider,
        actor,
        existing ? (enabled ? "enabled" : "updated") : "created",
        mode,
        saved.enabled,
        Boolean(stored),
        String(req.headers["x-request-id"] || "").slice(0, 128) || null,
      ],
    )
    await client.query("commit")
    return res.status(200).json({ provider: safeProvider(saved), message: "Ödeme sağlayıcısı ayarları güvenli biçimde kaydedildi." })
  } catch (error) {
    await client.query("rollback").catch(() => undefined)
    console.error("Popitry payment settings save failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({ message: "Ödeme sağlayıcısı kaydedilemedi. Şema migration'ı, veritabanı bağlantısı ve Supabase Vault erişimini kontrol et." })
  } finally {
    client.release()
  }
}
