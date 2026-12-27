import { createHash, randomBytes, randomUUID } from "node:crypto"
import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../../lib/popitry-db"
import { decryptIntegrationCredentials } from "../../../../../lib/popitry-integration-secrets"
import { createPaytrToken, signIyzicoRequest } from "../../../../../lib/popitry-payment-signatures"

type Provider = "iyzico" | "paytr" | "stripe-connect"

function actorId(req: AuthenticatedMedusaRequest) {
  return String(req.auth_context?.actor_id || "").trim()
}

function safeMessage(value: unknown) {
  const message = String(value || "Sağlayıcı testi başarısız.")
  return message.replace(/(apiKey|secretKey|merchantKey|merchantSalt|Authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[gizlendi]").slice(0, 500)
}

async function testIyzico(db: ReturnType<typeof getPopitryDb>, mode: string, credentials: Record<string, string>, actor: string) {
  const path = "/payment/iyzipos/checkoutform/initialize/auth/ecom"
  const baseUrl = mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com"
  const now = new Date().toISOString()
  const testRef = randomUUID()
  const callbackBase = (process.env.POPITRY_PAYMENT_TEST_CALLBACK_URL || "").replace(/\/$/, "")
  const callbackUrl = callbackBase || (process.env.BACKEND_URL || "").replace(/\/$/, "") + "/hooks/popitry/payment-test/iyzico"
  if (!callbackUrl.startsWith("https://")) throw new Error("POPITRY_PAYMENT_TEST_CALLBACK_URL must be a public HTTPS callback URL.")

  const address = {
    contactName: "Popitry Test",
    city: "Istanbul",
    country: "Turkey",
    address: "Popitry sandbox payment test",
    zipCode: "34000",
  }
  const body = {
    locale: "tr",
    conversationId: testRef,
    price: "1.00",
    paidPrice: "1.00",
    currency: "TRY",
    basketId: testRef,
    paymentGroup: "PRODUCT",
    callbackUrl: callbackUrl + "?ref=" + encodeURIComponent(testRef),
    enabledInstallments: [1],
    buyer: {
      id: "POPITRY-TEST",
      name: "Popitry",
      surname: "Test",
      gsmNumber: "+905555555555",
      email: "payment-test@popitry.invalid",
      identityNumber: "11111111111",
      lastLoginDate: now,
      registrationDate: now,
      registrationAddress: address.address,
      ip: "127.0.0.1",
      city: address.city,
      country: address.country,
      zipCode: address.zipCode,
    },
    shippingAddress: address,
    billingAddress: address,
    basketItems: [{
      id: "POPITRY-TEST-ITEM",
      name: "Popitry payment provider test",
      category1: "Test",
      itemType: "PHYSICAL",
      price: "1.00",
    }],
  }

  const bodyText = JSON.stringify(body)
  const signed = signIyzicoRequest(credentials.apiKey, credentials.secretKey, randomBytes(16).toString("hex"), path, bodyText)

  const response = await fetch(baseUrl + path, {
    method: "POST",
    headers: { authorization: signed.authorization, "x-iyzi-rnd": signed.randomKey, "content-type": "application/json" },
    body: bodyText,
    signal: AbortSignal.timeout(15_000),
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok || payload.status !== "success" || typeof payload.paymentPageUrl !== "string" || typeof payload.token !== "string") {
    throw new Error(String(payload.errorMessage || "iyzico test oturumu oluşturulamadı. API anahtarı, gizli anahtar ve mod kontrol edilmeli."))
  }

  await db.query(
    `insert into public.popitry_payment_provider_tests
      (provider, provider_reference, mode, amount_minor, currency, status, provider_token_hash, created_by)
     values ('iyzico', $1, $2, 100, 'TRY', 'pending', $3, $4)`,
    [testRef, mode, createHash("sha256").update(String(payload.token)).digest("hex"), actor],
  )
  return {
    status: "connection_verified" as const,
    message: "iyzico API kimlik bilgileri doğrulandı ve 1,00 TL ödeme oturumu oluşturuldu. Ödeme tamamlanınca imzalı callback tam test sonucunu kaydeder.",
    checkoutUrl: payload.paymentPageUrl,
    callbackUrl: callbackUrl + "?ref=" + encodeURIComponent(testRef),
  }
}

async function testPaytr(db: ReturnType<typeof getPopitryDb>, mode: string, credentials: Record<string, string>, actor: string, requestIp: string) {
  const merchantId = credentials.merchantId
  const merchantKey = credentials.merchantKey
  const merchantSalt = credentials.merchantSalt
  const merchantOid = "POPITRYTEST" + Date.now().toString(36).toUpperCase() + randomBytes(4).toString("hex").toUpperCase()
  const email = "payment-test@popitry.invalid"
  const userBasket = Buffer.from(JSON.stringify([["Popitry payment provider test", "1.00", 1]])).toString("base64")
  const paymentAmount = "100"
  const noInstallment = "0"
  const maxInstallment = "0"
  const currency = "TL"
  const testMode = mode === "test" ? "1" : "0"
  const token = createPaytrToken({
    merchantId, userIp: requestIp, merchantOid, email, paymentAmount, userBasket,
    noInstallment, maxInstallment, currency, testMode, merchantKey, merchantSalt,
  })

  const backendUrl = (process.env.BACKEND_URL || "").replace(/\\/$/, "")
  if (!backendUrl.startsWith("https://")) throw new Error("BACKEND_URL must be a public HTTPS URL.")
  const form = new URLSearchParams({
    merchant_id: merchantId,
    user_ip: requestIp,
    merchant_oid: merchantOid,
    email,
    payment_amount: paymentAmount,
    paytr_token: token,
    user_basket: userBasket,
    debug_on: "0",
    no_installment: noInstallment,
    max_installment: maxInstallment,
    user_name: "Popitry Test",
    user_address: "Popitry sandbox payment test",
    user_phone: "05555555555",
    merchant_ok_url: backendUrl + "/payment-test/result?status=success",
    merchant_fail_url: backendUrl + "/payment-test/result?status=failure",
    timeout_limit: "30",
    currency,
    test_mode: testMode,
    lang: "tr",
  })

  const response = await fetch("https://www.paytr.com/odeme/api/get-token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000),
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok || payload.status !== "success" || typeof payload.token !== "string") {
    throw new Error(String(payload.reason || payload.msg || "PayTR test oturumu oluşturulamadı. Mağaza bilgileri ve mod kontrol edilmeli."))
  }

  await db.query(
    `insert into public.popitry_payment_provider_tests
      (provider, provider_reference, mode, amount_minor, currency, status, provider_token_hash, created_by)
     values ('paytr', $1, $2, 100, 'TRY', 'pending', $3, $4)`,
    [merchantOid, mode, createHash("sha256").update(String(payload.token)).digest("hex"), actor],
  )
  return {
    status: "connection_verified" as const,
    message: "PayTR API kimlik bilgileri doğrulandı ve 1,00 TL iFrame oturumu oluşturuldu. Tam test için PayTR Mağaza Paneli Bildirim URL alanına aşağıdaki callback adresini kaydet.",
    checkoutUrl: "https://www.paytr.com/odeme/guvenli/" + payload.token,
    callbackUrl: (process.env.BACKEND_URL || "").replace(/\/$/, "") + "/hooks/popitry/payment-test/paytr",
  }
}

async function testStripe(mode: string, credentials: Record<string, string>) {
  const secretKey = credentials.secretKey
  const expectedPrefix = mode === "test" ? "sk_test_" : "sk_live_"
  if (!secretKey.startsWith(expectedPrefix)) {
    throw new Error(mode === "test" ? "Test modu için sk_test_ anahtarı gir." : "Canlı modu için sk_live_ anahtarı gir.")
  }
  if (!credentials.webhookSecret.startsWith("whsec_")) {
    throw new Error("Stripe webhook signing secret whsec_ ile başlamalı.")
  }
  const response = await fetch("https://api.stripe.com/v1/balance", {
    headers: { authorization: "Bearer " + secretKey },
    signal: AbortSignal.timeout(15_000),
  })
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) {
    const error = payload.error as Record<string, unknown> | undefined
    throw new Error(String(error?.message || "Stripe API kimlik doğrulaması başarısız."))
  }
  return {
    status: "connection_verified" as const,
    message: "Stripe API anahtarı doğrulandı. Canlı modu açmak için aşağıdaki adrese Stripe panelinden test webhook gönder; imza doğrulanınca etkinleştirebilirsin.",
    checkoutUrl: null,
    callbackUrl: (process.env.BACKEND_URL || "").replace(/\\/$/, "") + "/hooks/popitry/payment-test/stripe",
  }
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const actor = actorId(req)
  if (!actor) return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  const body = (req.body || {}) as Record<string, unknown>
  const provider = String(body.provider || "") as Provider
  const mode = String(body.mode || "test")
  if (mode !== "test" && mode !== "live") return res.status(400).json({ message: "Mode must be test or live." })
  if (!["iyzico", "paytr", "stripe-connect"].includes(provider)) {
    return res.status(400).json({ message: "Desteklenmeyen ödeme sağlayıcısı." })
  }

  const db = getPopitryDb()
  try {
    const found = await db.query(
      `select mode, credentials_ciphertext, credentials_iv
         from public.popitry_payment_provider_configs
        where provider = $1 and mode = $2 limit 1`,
      [provider, mode],
    )
    const row = found.rows[0]
    if (!row?.credentials_ciphertext || !row?.credentials_iv) {
      return res.status(404).json({ message: "Önce sağlayıcı API bilgilerini kaydet." })
    }
    const credentials = decryptIntegrationCredentials(String(row.credentials_ciphertext), String(row.credentials_iv))
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()
    const requestIp = forwarded || String(req.ip || "")
    if (provider === "paytr" && (!requestIp || requestIp === "::1" || requestIp === "127.0.0.1")) {
      return res.status(400).json({ message: "PayTR test isteği için gerçek istemci IP adresi alınamadı." })
    }

    let result
    if (provider === "iyzico") result = await testIyzico(db, mode, credentials, actor)
    else if (provider === "paytr") result = await testPaytr(db, mode, credentials, actor, requestIp)
    else result = await testStripe(mode, credentials)

    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = $2,
              last_test_message = $3,
              last_tested_at = now(),
              updated_at = now(),
              version = version + 1
        where provider = $1 and mode = $4`,
      [provider, result.status, result.message, mode],
    )
    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, enabled, credential_changed)
       select provider, $2, 'test_succeeded', mode, enabled, false
         from public.popitry_payment_provider_configs
        where provider = $1 and mode = $3`,
      [provider, actor, mode],
    )
    return res.status(200).json(result)
  } catch (error) {
    const message = safeMessage(error instanceof Error ? error.message : "Sağlayıcı testi başarısız.")
    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = 'failed',
              last_test_message = $2,
              last_tested_at = now(),
              updated_at = now(),
              version = version + 1
        where provider = $1 and mode = $3`,
      [provider, message, mode],
    ).catch(() => undefined)
    await db.query(
      `insert into public.popitry_payment_provider_audit
        (provider, actor_id, action, mode, credential_changed)
       values ($1, $2, 'test_failed', $3, false)`,
      [provider, actor, mode],
    ).catch(() => undefined)
    console.error("Popitry payment provider test failed:", message)
    return res.status(400).json({ status: "failed", message })
  }
}
