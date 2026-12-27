import { createHash, randomBytes, randomUUID } from "node:crypto"
import { BigNumber } from "@medusajs/framework/utils"
import type {
  InitiatePaymentInput, InitiatePaymentOutput, ProviderWebhookPayload,
  RefundPaymentInput, RefundPaymentOutput, WebhookActionResult,
} from "@medusajs/framework/types"
import { getPopitryDb } from "../../lib/popitry-db"
import { signIyzicoRequest, verifyIyzicoCheckoutResponse, verifyIyzicoResponseSignature } from "../../lib/popitry-payment-signatures"
import { PopitryPaymentProviderBase, PopitryPaymentTransaction } from "../popitry-payment-providers/base"

function asText(value: unknown) {
  return String(value ?? "").trim()
}

function addressFrom(data: Record<string, unknown>, customer: Record<string, unknown>) {
  const billing = (data.billingAddress || data.billing_address || customer.billing_address || {}) as Record<string, unknown>
  const shipping = (data.shippingAddress || data.shipping_address || {}) as Record<string, unknown>
  const source = Object.keys(billing).length ? billing : shipping
  const city = asText(source.city)
  const country = asText(source.country || source.country_code || "Turkey")
  const zipCode = asText(source.zipCode || source.postal_code || source.postalCode || "00000")
  const address = [source.address_1, source.address_2, source.address, source.street].map(asText).filter(Boolean).join(" ")
  const contactName = [source.first_name, source.last_name].map(asText).filter(Boolean).join(" ") || "Popitry Customer"
  if (!city || !address) throw new Error("iyzico için fatura adresi ve şehir bilgisi gereklidir.")
  return { contactName, city, country, address, zipCode }
}

function basketItems(data: Record<string, unknown>, amount: string, sessionId: string) {
  const input = Array.isArray(data.basketItems) ? data.basketItems : []
  if (input.length) {
    return input.map((item, index) => {
      const row = item as Record<string, unknown>
      const price = Number(row.price || 0)
      if (!Number.isFinite(price) || price <= 0) throw new Error("iyzico sepet kaleminin fiyatı geçersiz.")
      return {
        id: asText(row.id || "item-" + index),
        name: asText(row.name || row.title || "Popitry Product").slice(0, 120),
        category1: asText(row.category1 || row.category || "General").slice(0, 50),
        itemType: "PHYSICAL",
        price: price.toFixed(2),
      }
    })
  }
  return [{
    id: sessionId,
    name: "Popitry Order",
    category1: "General",
    itemType: "PHYSICAL",
    price: amount,
  }]
}

class IyzicoPaymentProviderService extends PopitryPaymentProviderBase {
  static identifier = "iyzico"

  constructor(container: Record<string, unknown>) {
    super(container, "iyzico")
  }

  static validateOptions() {}

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await this.loadConfig(undefined, true)
    if (String(input.currency_code).toUpperCase() !== "TRY") {
      throw new Error("iyzico sağlayıcısı şu anda yalnızca TRY para birimini destekliyor.")
    }
    const sessionId = this.getSessionId(input)
    const amountMinor = this.amountMinor(input.amount)
    const amount = this.majorAmount(amountMinor)
    const data = (input.data || {}) as Record<string, unknown>
    const customer = (input.context?.customer || {}) as Record<string, unknown>
    const ip = asText(data.ip)
    if (!ip) throw new Error("iyzico ödeme güvenliği için sunucu tarafından alınan müşteri IP adresi gereklidir.")
    const identityNumber = asText(data.identityNumber || data.tckn || (config.mode === "test" ? "11111111111" : ""))
    if (!/^\d{11}$/.test(identityNumber)) {
      throw new Error("iyzico canlı ödemesi için müşterinin 11 haneli T.C. kimlik numarası gereklidir.")
    }
    const firstName = asText(customer.first_name || data.firstName)
    const lastName = asText(customer.last_name || data.lastName)
    const email = asText(customer.email || data.email)
    const phone = asText(customer.phone || data.phone)
    if (!firstName || !lastName || !email || !phone) {
      throw new Error("iyzico için müşteri adı, soyadı, e-posta ve telefon bilgileri gereklidir.")
    }
    const address = addressFrom(data, customer)
    const providerReference = this.newReference("POP")
    const callbackBase = (process.env.BACKEND_URL || "").replace(/\/$/, "")
    if (!callbackBase.startsWith("https://")) throw new Error("BACKEND_URL public HTTPS olmalıdır.")
    const callbackUrl = callbackBase + "/hooks/payment/iyzico"
    const body = {
      locale: "tr",
      conversationId: providerReference,
      price: amount,
      paidPrice: amount,
      currency: "TRY",
      basketId: providerReference,
      paymentGroup: "PRODUCT",
      callbackUrl,
      enabledInstallments: Array.isArray(data.enabledInstallments) ? data.enabledInstallments : [1],
      buyer: {
        id: asText(customer.id || sessionId),
        name: firstName,
        surname: lastName,
        gsmNumber: phone,
        email,
        identityNumber,
        lastLoginDate: new Date().toISOString(),
        registrationDate: new Date().toISOString(),
        registrationAddress: address.address,
        ip,
        city: address.city,
        country: address.country,
        zipCode: address.zipCode,
      },
      shippingAddress: address,
      billingAddress: address,
      basketItems: basketItems(data, amount, sessionId),
    }
    const path = "/payment/iyzipos/checkoutform/initialize/auth/ecom"
    const bodyText = JSON.stringify(body)
    const signed = signIyzicoRequest(config.credentials.apiKey, config.credentials.secretKey, randomBytes(16).toString("hex"), path, bodyText)
    const response = await fetch(String(config.baseUrl || "https://sandbox-api.iyzipay.com") + path, {
      method: "POST",
      headers: {
        authorization: signed.authorization,
        "x-iyzi-rnd": signed.randomKey,
        "content-type": "application/json",
      },
      body: bodyText,
      signal: AbortSignal.timeout(20_000),
    })
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok || payload.status !== "success" || typeof payload.token !== "string" || typeof payload.paymentPageUrl !== "string") {
      throw new Error(asText(payload.errorMessage || "iyzico ödeme oturumu oluşturulamadı."))
    }

    const token = String(payload.token)
    const tokenHash = createHash("sha256").update(token).digest("hex")
    await this.createTransaction({
      providerReference,
      sessionId,
      amountMinor,
      mode: config.mode,
      providerTokenHash: tokenHash,
      customerIp: ip,
    })
    return {
      id: providerReference,
      status: "pending",
      data: {
        provider: "iyzico",
        providerReference,
        sessionId,
        token,
        paymentPageUrl: payload.paymentPageUrl,
        checkoutFormContent: payload.checkoutFormContent || null,
        amountMinor,
        currency: "TRY",
        mode: config.mode,
      },
    }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.context?.session_id)
    if (!transaction || !transaction.provider_payment_transaction_id) {
      throw new Error("iyzico iadesi için doğrulanmış ödeme işlem numarası bulunamadı.")
    }
    const amountMinor = this.amountMinor(input.amount)
    const idempotencyKey = asText(input.context?.idempotency_key) || randomUUID()
    const db = getPopitryDb()
    const client = await db.connect()
    let refundId: string
    try {
      await client.query("begin")
      const locked = await client.query("select * from public.popitry_payment_transactions where id = $1 for update", [transaction.id])
      const row = locked.rows[0]
      if (!row || Number(row.refunded_amount_minor) + amountMinor > Number(row.amount_minor)) {
        await client.query("rollback")
        throw new Error("İade tutarı kalan tahsilat tutarını aşamaz.")
      }
      const existing = await client.query(
        "select id, status from public.popitry_payment_refunds where provider = 'iyzico' and idempotency_key = $1 limit 1",
        [idempotencyKey],
      )
      if (existing.rows[0]?.status === "succeeded") {
        await client.query("commit")
        return { data: { ...(input.data || {}), refundId: existing.rows[0].id, status: "succeeded" } }
      }
      if (existing.rows[0]) {
        await client.query("rollback")
        throw new Error("Bu iade isteği daha önce başlatılmış; sağlayıcı durumu uzlaştırılmadan tekrar gönderilmeyecek.")
      }
      const inserted = await client.query(
        "insert into public.popitry_payment_refunds (provider, provider_reference, idempotency_key, amount_minor, status) values ('iyzico', $1, $2, $3, 'pending') returning id",
        [transaction.provider_reference, idempotencyKey, amountMinor],
      )
      refundId = String(inserted.rows[0].id)
      await client.query("commit")
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }

    const config = await this.loadConfig(transaction.mode, false)
    const path = "/payment/refund"
    const body = {
      locale: "tr",
      conversationId: idempotencyKey,
      paymentTransactionId: transaction.provider_payment_transaction_id,
      price: this.majorAmount(amountMinor),
      currency: "TRY",
      ip: asText((input.data || {}).ip || "127.0.0.1"),
    }
    const bodyText = JSON.stringify(body)
    const signed = signIyzicoRequest(config.credentials.apiKey, config.credentials.secretKey, randomBytes(16).toString("hex"), path, bodyText)
    try {
      const response = await fetch(String(config.baseUrl || "https://sandbox-api.iyzipay.com") + path, {
        method: "POST",
        headers: { authorization: signed.authorization, "x-iyzi-rnd": signed.randomKey, "content-type": "application/json" },
        body: bodyText,
        signal: AbortSignal.timeout(20_000),
      })
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || payload.status !== "success") {
        await db.query("update public.popitry_payment_refunds set status = 'failed', error_message = $2, updated_at = now() where id = $1", [refundId, asText(payload.errorMessage || "iyzico refund failed").slice(0, 400)])
        throw new Error(asText(payload.errorMessage || "iyzico iade işlemi başarısız."))
      }
      const client = await db.connect()
      try {
        await client.query("begin")
        await client.query("update public.popitry_payment_refunds set status = 'succeeded', provider_refund_id = $2, updated_at = now() where id = $1", [refundId, asText(payload.paymentId || payload.paymentTransactionId)])
        await client.query(
          "update public.popitry_payment_transactions set refunded_amount_minor = refunded_amount_minor + $2, status = case when refunded_amount_minor + $2 >= amount_minor then 'refunded' else 'partially_refunded' end, updated_at = now() where id = $1",
          [transaction.id, amountMinor],
        )
        await client.query("commit")
      } catch (error) {
        await client.query("rollback").catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
      return { data: { ...(input.data || {}), refundId, providerRefundId: payload.paymentId || null, status: "succeeded" } }
    } catch (error) {
      await db.query("update public.popitry_payment_refunds set status = 'unknown', error_message = $2, updated_at = now() where id = $1 and status = 'pending'", [refundId, asText(error instanceof Error ? error.message : "refund result unknown").slice(0, 400)]).catch(() => undefined)
      throw error
    }
  }

  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const body = (payload.data || {}) as Record<string, unknown>
    const token = asText(body.token)
    if (!token) return { action: "not_supported" }
    const tokenHash = createHash("sha256").update(token).digest("hex")
    const db = getPopitryDb()
    const raw = Buffer.isBuffer(payload.rawData) ? payload.rawData : Buffer.from(String(payload.rawData || ""))
    const payloadHash = createHash("sha256").update(raw).digest("hex")
    const eventId = createHash("sha256").update("iyzico:" + tokenHash).digest("hex")

    // First handle admin-created test checkouts on this same signed provider webhook.
    const testResult = await db.query(
      "select * from public.popitry_payment_provider_tests where provider = 'iyzico' and provider_token_hash = $1 limit 1",
      [tokenHash],
    )
    const test = testResult.rows[0]
    if (test) {
      if (test.status === "test_payment_verified") return { action: "not_supported" }
      const config = await this.loadConfig(String(test.mode), false)
      const path = "/payment/iyzipos/checkoutform/auth/ecom/detail"
      const requestBody = JSON.stringify({ locale: "tr", conversationId: String(test.provider_reference), token })
      const signed = signIyzicoRequest(config.credentials.apiKey, config.credentials.secretKey, randomBytes(16).toString("hex"), path, requestBody)
      const response = await fetch(String(config.baseUrl || "https://sandbox-api.iyzipay.com") + path, {
        method: "POST",
        headers: { authorization: signed.authorization, "x-iyzi-rnd": signed.randomKey, "content-type": "application/json" },
        body: requestBody,
        signal: AbortSignal.timeout(20_000),
      })
      const detail = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || !verifyIyzicoResponseSignature(detail, config.credentials.secretKey) ||
        String(detail.conversationId || "") !== String(test.provider_reference)) {
        await db.query(
          "update public.popitry_payment_provider_tests set status = 'failed', failure_code = 'INVALID_PROVIDER_RESPONSE', failure_message = 'iyzico response signature or conversation did not match', updated_at = now(), completed_at = now() where id = $1 and status = 'pending'",
          [test.id],
        )
        await db.query(
          "update public.popitry_payment_provider_configs set last_test_status = 'failed', last_test_message = 'iyzico test callback doğrulanamadı.', last_tested_at = now(), updated_at = now(), version = version + 1 where provider = 'iyzico' and mode = $1",
          [test.mode],
        )
        await this.recordWebhookEvent(eventId, String(test.provider_reference), payloadHash)
        await this.finishWebhookEvent(eventId, "failed", "iyzico test callback signature mismatch")
        return { action: "not_supported" }
      }
      if (detail.paymentStatus === "SUCCESS" && Number(detail.fraudStatus) === 1 &&
        verifyIyzicoCheckoutResponse(detail, config.credentials.secretKey, String(test.provider_reference), Number(test.amount_minor))) {
        await db.query(
          "update public.popitry_payment_provider_tests set status = 'test_payment_verified', provider_payment_id = $2, updated_at = now(), completed_at = now() where id = $1 and status = 'pending'",
          [test.id, asText(detail.paymentId || detail.paymentTransactionId)],
        )
        await db.query(
          "update public.popitry_payment_provider_configs set last_test_status = 'test_payment_verified', last_test_message = 'iyzico test ödemesi ve imzalı callback doğrulandı.', last_tested_at = now(), updated_at = now(), version = version + 1 where provider = 'iyzico' and mode = $1",
          [test.mode],
        )
        await db.query(
          "insert into public.popitry_payment_provider_audit (provider, actor_id, action, mode, enabled, credential_changed) values ('iyzico', 'provider:webhook', 'test_succeeded', $1, false, false)",
          [test.mode],
        )
        await this.recordWebhookEvent(eventId, String(test.provider_reference), payloadHash)
        await this.finishWebhookEvent(eventId, "processed")
      } else if (detail.paymentStatus === "FAILURE" || Number(detail.fraudStatus) === -1) {
        await db.query(
          "update public.popitry_payment_provider_tests set status = 'failed', failure_code = 'PAYMENT_FAILED', failure_message = 'iyzico test payment failed', updated_at = now(), completed_at = now() where id = $1 and status = 'pending'",
          [test.id],
        )
        await db.query(
          "update public.popitry_payment_provider_configs set last_test_status = 'failed', last_test_message = 'iyzico test ödemesi başarısız.', last_tested_at = now(), updated_at = now(), version = version + 1 where provider = 'iyzico' and mode = $1",
          [test.mode],
        )
        await this.recordWebhookEvent(eventId, String(test.provider_reference), payloadHash)
        await this.finishWebhookEvent(eventId, "failed", "iyzico test payment failed")
      }
      return { action: "not_supported" }
    }

    const transactionResult = await db.query(
      "select * from public.popitry_payment_transactions where provider = 'iyzico' and provider_token_hash = $1 limit 1",
      [tokenHash],
    )
    const transaction = transactionResult.rows[0] as PopitryPaymentTransaction | undefined
    if (!transaction) return { action: "not_supported" }
    if (transaction.status === "paid") return this.webhookResult(transaction)

    await this.recordWebhookEvent(eventId, transaction.provider_reference, payloadHash)
    try {
      const config = await this.loadConfig(transaction.mode, false)
      const path = "/payment/iyzipos/checkoutform/auth/ecom/detail"
      const requestBody = JSON.stringify({ locale: "tr", conversationId: transaction.provider_reference, token })
      const signed = signIyzicoRequest(config.credentials.apiKey, config.credentials.secretKey, randomBytes(16).toString("hex"), path, requestBody)
      const response = await fetch(String(config.baseUrl || "https://sandbox-api.iyzipay.com") + path, {
        method: "POST",
        headers: { authorization: signed.authorization, "x-iyzi-rnd": signed.randomKey, "content-type": "application/json" },
        body: requestBody,
        signal: AbortSignal.timeout(20_000),
      })
      const detail = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || !verifyIyzicoResponseSignature(detail, config.credentials.secretKey) ||
        String(detail.conversationId || "") !== transaction.provider_reference ||
        String(detail.currency || "").toUpperCase() !== "TRY" ||
        Number(detail.paidPrice) < Number(transaction.amount_minor) / 100) {
        await this.finishWebhookEvent(eventId, "failed", "iyzico payment response signature or amount mismatch")
        throw new Error("iyzico ödeme yanıtı imza, sipariş veya tutar doğrulamasından geçemedi.")
      }
      if (detail.paymentStatus === "FAILURE" || Number(detail.fraudStatus) === -1) {
        await this.markTransactionFailed(transaction)
        await this.finishWebhookEvent(eventId, "failed", "iyzico payment failed")
        return { action: "failed", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(Number(transaction.amount_minor) / 100) } }
      }
      if (detail.paymentStatus !== "SUCCESS" || Number(detail.fraudStatus) !== 1) {
        await this.finishWebhookEvent(eventId, "ignored", "iyzico payment is still pending review")
        return { action: "pending_authorization", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(Number(transaction.amount_minor) / 100) } }
      }
      if (!verifyIyzicoCheckoutResponse(detail, config.credentials.secretKey, transaction.provider_reference, Number(transaction.amount_minor))) {
        await this.finishWebhookEvent(eventId, "failed", "iyzico payment was not fully authorized")
        return { action: "failed", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(Number(transaction.amount_minor) / 100) } }
      }
      const paid = await this.markTransactionPaid(transaction, asText(detail.paymentId), asText(detail.paymentTransactionId))
      await this.finishWebhookEvent(eventId, "processed")
      return this.webhookResult(paid)
    } catch (error) {
      await this.finishWebhookEvent(eventId, "failed", asText(error instanceof Error ? error.message : "iyzico webhook failed"))
      throw error
    }
  }
}

export default IyzicoPaymentProviderService

