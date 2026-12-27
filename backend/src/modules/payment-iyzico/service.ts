import { createHash, randomBytes, randomUUID } from "node:crypto"
import { BigNumber } from "@medusajs/framework/utils"
import type {
  InitiatePaymentInput, InitiatePaymentOutput, ProviderWebhookPayload,
  RefundPaymentInput, RefundPaymentOutput, WebhookActionResult,
} from "@medusajs/framework/types"
import { getPopitryDb } from "../../lib/popitry-db"
import { parsePopitryWebhookBody } from "../../lib/popitry-webhook-body"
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

function basketItems(_data: Record<string, unknown>, amount: string, sessionId: string) {
  // Keep one provider-side basket item until Popitry seller sub-merchant allocation is configured.
  // The complete itemized cart remains in the Mercury order; this one payment item keeps refunds deterministic.
  return [{
    id: sessionId,
    name: "Popitry Marketplace Order",
    category1: "Marketplace",
    itemType: "PHYSICAL",
    price: amount,
  }]
}

class IyzicoPaymentProviderService extends PopitryPaymentProviderBase {
  static identifier = "iyzico"

  constructor(container: Record<string, unknown>, _options: Record<string, unknown> = {}) {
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
    const callbackUrl = callbackBase + "/hooks/payment/iyzico_iyzico"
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
    const path = "/payment/iyzipos/checkoutform/initialize/ecom"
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
    const transaction = await this.findTransaction(input.data, input.data?.sessionId as string | undefined)
    if (!transaction || !["paid", "partially_refunded", "refunded"].includes(transaction.status)) {
      throw new Error("iyzico iadesi için doğrulanmış ödeme kaydı bulunamadı.")
    }
    const amountMinor = this.amountMinor(input.amount)
    const idempotencyKey = asText(input.context?.idempotency_key) || randomUUID()
    const reservation = await this.reserveRefund(transaction, amountMinor, idempotencyKey)
    if (reservation.alreadySucceeded) {
      return { data: { ...(input.data || {}), refundId: reservation.refundId, status: "succeeded" } }
    }

    let providerCallStarted = false
    try {
      const config = await this.loadConfig(transaction.mode, false)
      const ip = asText(transaction.customer_ip)
      if (!ip) {
        await this.failRefund(transaction, reservation.refundId, amountMinor, "Customer IP missing for iyzico refund.")
        throw new Error("iyzico iadesi için kayıtlı müşteri IP adresi bulunamadı.")
      }
      const path = "/payment/iyzipos/refund"
      const providerConversationId = createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32)
      const body = {
        locale: "tr",
        conversationId: providerConversationId,
        paymentTransactionId: transaction.provider_payment_transaction_id,
        price: this.majorAmount(amountMinor),
        currency: "TRY",
        ip,
      }
      const bodyText = JSON.stringify(body)
      const signed = signIyzicoRequest(config.credentials.apiKey, config.credentials.secretKey, randomBytes(16).toString("hex"), path, bodyText)
      providerCallStarted = true
      const response = await fetch(String(config.baseUrl || "https://sandbox-api.iyzipay.com") + path, {
        method: "POST",
        headers: { authorization: signed.authorization, "x-iyzi-rnd": signed.randomKey, "content-type": "application/json" },
        body: bodyText,
        signal: AbortSignal.timeout(20_000),
      })
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || payload.status !== "success") {
        const message = asText(payload.errorMessage || "iyzico refund failed")
        await this.failRefund(transaction, reservation.refundId, amountMinor, message)
        throw new Error(message)
      }
      await this.completeRefund(transaction, reservation.refundId, amountMinor, asText(payload.paymentId || payload.paymentTransactionId))
      return { data: { ...(input.data || {}), refundId: reservation.refundId, providerRefundId: payload.paymentId || null, status: "succeeded" } }
    } catch (error) {
      if (providerCallStarted) {
        await this.markRefundUnknown(reservation.refundId, asText(error instanceof Error ? error.message : "iyzico refund result unknown")).catch(() => undefined)
      } else {
        await this.failRefund(transaction, reservation.refundId, amountMinor, asText(error instanceof Error ? error.message : "iyzico refund could not be started")).catch(() => undefined)
      }
      throw error
    }
  }


  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const body = parsePopitryWebhookBody(payload.data, payload.rawData, payload.headers)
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
        return { action: "pending", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(Number(transaction.amount_minor) / 100) } }
      }
      if (!verifyIyzicoCheckoutResponse(detail, config.credentials.secretKey, transaction.provider_reference, Number(transaction.amount_minor))) {
        await this.finishWebhookEvent(eventId, "failed", "iyzico payment was not fully authorized")
        return { action: "failed", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(Number(transaction.amount_minor) / 100) } }
      }
      const itemTransactions = Array.isArray(detail.itemTransactions) ? detail.itemTransactions as Array<Record<string, unknown>> : []
      const paymentTransactionId = asText(itemTransactions[0]?.paymentTransactionId)
      if (!paymentTransactionId) {
        await this.finishWebhookEvent(eventId, "failed", "iyzico item transaction ID missing")
        throw new Error("iyzico yanıtında iade için ödeme işlem numarası bulunamadı.")
      }
      const paid = await this.markTransactionPaid(transaction, asText(detail.paymentId), paymentTransactionId)
      await this.finishWebhookEvent(eventId, "processed")
      return this.webhookResult(paid)
    } catch (error) {
      await this.finishWebhookEvent(eventId, "failed", asText(error instanceof Error ? error.message : "iyzico webhook failed"))
      throw error
    }
  }
}

export default IyzicoPaymentProviderService

