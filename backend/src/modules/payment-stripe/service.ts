import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { BigNumber, ModuleProvider, Modules } from "@medusajs/framework/utils"
import type {
  InitiatePaymentInput, InitiatePaymentOutput, ProviderWebhookPayload,
  RefundPaymentInput, RefundPaymentOutput, WebhookActionResult,
  GetPaymentStatusInput, GetPaymentStatusOutput, AuthorizePaymentInput, AuthorizePaymentOutput,
  CancelPaymentInput, CancelPaymentOutput, DeletePaymentInput, DeletePaymentOutput,
} from "@medusajs/framework/types"
import { getPopitryDb } from "../../lib/popitry-db"
import { parsePopitryWebhookBody } from "../../lib/popitry-webhook-body"
import { PopitryPaymentProviderBase, PopitryPaymentTransaction } from "../popitry-payment-providers/base"

function textValue(value: unknown) {
  return String(value ?? "").trim()
}

function verifyStripeSignature(rawBody: Buffer, header: string, secret: string) {
  const parts = header.split(",").map((part) => part.trim())
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2)
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3))
  if (!timestamp || !signatures.length) return false
  const timestampNumber = Number(timestamp)
  if (!Number.isFinite(timestampNumber) || Math.abs(Date.now() / 1000 - timestampNumber) > 300) return false
  const expected = createHmac("sha256", secret).update(timestamp + "." + rawBody.toString("utf8")).digest("hex")
  const expectedBytes = Buffer.from(expected)
  return signatures.some((signature) => {
    const received = Buffer.from(signature)
    return expectedBytes.length === received.length && timingSafeEqual(expectedBytes, received)
  })
}

class StripePaymentProviderService extends PopitryPaymentProviderBase {
  static identifier = "stripe"

  constructor(container: Record<string, unknown>) {
    super(container, "stripe")
  }

  static validateOptions() {}

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await this.loadConfig(undefined, true)
    const sessionId = this.getSessionId(input)
    const amountMinor = this.amountMinor(input.amount)
    const currency = String(input.currency_code || "").toLowerCase()
    if (currency !== "try") throw new Error("Stripe Popitry ödeme sağlayıcısı şu anda yalnızca TRY destekliyor.")
    const data = (input.data || {}) as Record<string, unknown>
    const customer = (input.context?.customer || {}) as Record<string, unknown>
    const email = textValue(customer.email || data.email)
    const description = textValue(data.description || "Popitry marketplace order").slice(0, 200)
    const idempotencyKey = "popitry-payment-" + createHash("sha256").update(sessionId).digest("hex").slice(0, 40)
    const form = new URLSearchParams({
      amount: String(amountMinor),
      currency: "try",
      "automatic_payment_methods[enabled]": "true",
      "capture_method": "automatic",
      description,
      "metadata[medusa_session_id]": sessionId,
      "metadata[popitry_provider]": "stripe",
    })
    if (email) form.set("receipt_email", email)

    const response = await fetch("https://api.stripe.com/v1/payment_intents", {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.credentials.secretKey,
        "content-type": "application/x-www-form-urlencoded",
        "idempotency-key": idempotencyKey,
      },
      body: form.toString(),
      signal: AbortSignal.timeout(20_000),
    })
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok || typeof payload.id !== "string" || typeof payload.client_secret !== "string") {
      const error = payload.error as Record<string, unknown> | undefined
      throw new Error(textValue(error?.message || "Stripe PaymentIntent oluşturulamadı."))
    }

    await this.createTransaction({
      providerReference: String(payload.id),
      sessionId,
      amountMinor,
      mode: config.mode,
      customerIp: textValue(data.ip) || null,
    })
    return {
      id: String(payload.id),
      status: "pending",
      data: {
        provider: "stripe",
        providerReference: String(payload.id),
        sessionId,
        clientSecret: String(payload.client_secret),
        publishableKey: config.credentials.publishableKey,
        amountMinor,
        currency: "TRY",
        mode: config.mode,
      },
    }
  }

  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const rawBody = Buffer.isBuffer(payload.rawData) ? payload.rawData : Buffer.from(String(payload.rawData || ""))
    const headers = (payload.headers || {}) as Record<string, unknown>
    const signatureHeader = textValue(headers["stripe-signature"] || headers["Stripe-Signature"])
    if (!rawBody.length || !signatureHeader) throw new Error("Stripe webhook raw body or signature header is missing.")

    const event = parsePopitryWebhookBody(payload.data, payload.rawData, payload.headers)
    const mode = Boolean(event.livemode) ? "live" : "test"
    const config = await this.loadConfig(mode, false)
    if (!verifyStripeSignature(rawBody, signatureHeader, config.credentials.webhookSecret)) {
      throw new Error("Stripe webhook signature is invalid.")
    }

    const eventId = textValue(event.id) || createHash("sha256").update(rawBody).digest("hex")
    const eventType = textValue(event.type)
    const object = ((event.data as Record<string, unknown> | undefined)?.object || {}) as Record<string, unknown>
    const providerReference = textValue(object.id)
    const payloadHash = createHash("sha256").update(rawBody).digest("hex")
    await this.recordWebhookEvent(eventId, providerReference || eventType || "stripe-event", payloadHash)

    const db = getPopitryDb()
    await db.query(
      "update public.popitry_payment_provider_configs set last_test_status = 'webhook_verified', last_test_message = $2, last_tested_at = now(), updated_at = now(), version = version + 1 where provider = 'stripe' and mode = $1",
      [mode, eventType + " webhook signature verified"],
    ).catch(() => undefined)

    if (!providerReference || !eventType.startsWith("payment_intent.")) {
      await this.finishWebhookEvent(eventId, "processed")
      return { action: "not_supported" }
    }

    const transaction = await this.findTransaction({ providerReference })
    if (!transaction) {
      await this.finishWebhookEvent(eventId, "ignored", "Stripe event has no matching Popitry payment session")
      return { action: "not_supported" }
    }
    if (transaction.mode !== mode) {
      await this.finishWebhookEvent(eventId, "failed", "Stripe event mode did not match the payment session")
      throw new Error("Stripe event mode does not match the payment session.")
    }
    if (transaction.status === "paid") {
      await this.finishWebhookEvent(eventId, "processed")
      return this.webhookResult(transaction)
    }

    const expectedAmount = Number(transaction.amount_minor)
    const receivedAmount = Number(object.amount_received ?? object.amount)
    const currency = textValue(object.currency).toUpperCase()
    const metadata = (object.metadata || {}) as Record<string, unknown>
    const sessionMatches = textValue(metadata.medusa_session_id) === transaction.medusa_session_id

    if (eventType === "payment_intent.succeeded") {
      if (receivedAmount !== expectedAmount || currency !== "TRY" || !sessionMatches) {
        await this.markTransactionFailed(transaction)
        await this.finishWebhookEvent(eventId, "failed", "Stripe amount, currency, or session metadata mismatch")
        return { action: "failed", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(expectedAmount / 100) } }
      }
      const paid = await this.markTransactionPaid(transaction, providerReference)
      await this.finishWebhookEvent(eventId, "processed")
      return this.webhookResult(paid)
    }

    if (eventType === "payment_intent.payment_failed" || eventType === "payment_intent.canceled") {
      await this.markTransactionFailed(transaction)
      await this.finishWebhookEvent(eventId, "failed", eventType)
      return { action: "failed", data: { session_id: transaction.medusa_session_id, amount: new BigNumber(expectedAmount / 100) } }
    }

    await this.finishWebhookEvent(eventId, "ignored")
    return { action: "not_supported" }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const transaction = await this.findTransaction(input.data, input.context?.session_id)
    if (!transaction || transaction.status !== "pending") {
      return this.statusFromData(input.data, input.context?.session_id)
    }
    const config = await this.loadConfig(transaction.mode, false)
    const response = await fetch("https://api.stripe.com/v1/payment_intents/" + encodeURIComponent(transaction.provider_reference), {
      method: "GET",
      headers: { authorization: "Bearer " + config.credentials.secretKey },
      signal: AbortSignal.timeout(15_000),
    })
    const payment = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok) throw new Error("Stripe ödeme durumu sorgulanamadı.")
    const status = textValue(payment.status)
    if (status === "succeeded") {
      if (Number(payment.amount_received) !== Number(transaction.amount_minor) ||
        textValue(payment.currency).toUpperCase() !== "TRY") {
        await this.markTransactionFailed(transaction)
        throw new Error("Stripe tahsilat tutarı veya para birimi Popitry siparişiyle eşleşmiyor.")
      }
      await this.markTransactionPaid(transaction, transaction.provider_reference)
    } else if (status === "canceled") {
      const db = getPopitryDb()
      await db.query("update public.popitry_payment_transactions set status = 'canceled', updated_at = now() where id = $1 and status = 'pending'", [transaction.id])
    } else if (status === "requires_payment_method" && payment.last_payment_error) {
      // Keep the session retryable; the storefront may collect a new payment method.
    }
    return this.statusFromData(input.data, input.context?.session_id)
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const result = await this.getPaymentStatus(input as GetPaymentStatusInput)
    return { status: result.status, data: result.data }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.context?.session_id)
    if (!transaction || transaction.status === "canceled") return { data: input.data || {} }
    if (["paid", "partially_refunded", "refunded"].includes(transaction.status)) {
      throw new Error("Tahsil edilmiş Stripe ödemesi iptal edilemez; iade işlemi kullanılmalı.")
    }
    const config = await this.loadConfig(transaction.mode, false)
    const form = new URLSearchParams({ cancellation_reason: "requested_by_customer" })
    const response = await fetch("https://api.stripe.com/v1/payment_intents/" + encodeURIComponent(transaction.provider_reference) + "/cancel", {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.credentials.secretKey,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    })
    const result = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok) {
      const error = result.error as Record<string, unknown> | undefined
      throw new Error(textValue(error?.message || "Stripe payment intent could not be canceled."))
    }
    const db = getPopitryDb()
    await db.query("update public.popitry_payment_transactions set status = 'canceled', updated_at = now() where id = $1 and status = 'pending'", [transaction.id])
    return { data: { ...(input.data || {}), transactionStatus: "canceled" } }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return this.cancelPayment(input as CancelPaymentInput)
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.context?.session_id)
    if (!transaction || !["paid", "partially_refunded", "refunded"].includes(transaction.status)) {
      throw new Error("Stripe iadesi için doğrulanmış ödeme kaydı bulunamadı.")
    }
    const amountMinor = this.amountMinor(input.amount)
    const idempotencyKey = textValue(input.context?.idempotency_key) || randomUUID()
    const reservation = await this.reserveRefund(transaction, amountMinor, idempotencyKey)
    if (reservation.alreadySucceeded) {
      return { data: { ...(input.data || {}), refundId: reservation.refundId, status: "succeeded" } }
    }

    let providerCallStarted = false
    try {
      const config = await this.loadConfig(transaction.mode, false)
      const form = new URLSearchParams({
        payment_intent: transaction.provider_reference,
        amount: String(amountMinor),
        reason: "requested_by_customer",
      })
      providerCallStarted = true
      const response = await fetch("https://api.stripe.com/v1/refunds", {
        method: "POST",
        headers: {
          authorization: "Bearer " + config.credentials.secretKey,
          "content-type": "application/x-www-form-urlencoded",
          "idempotency-key": idempotencyKey,
        },
        body: form.toString(),
        signal: AbortSignal.timeout(20_000),
      })
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || payload.status !== "succeeded") {
        const error = payload.error as Record<string, unknown> | undefined
        const message = textValue(error?.message || "Stripe refund was not completed.")
        await this.failRefund(transaction, reservation.refundId, amountMinor, message)
        throw new Error(message)
      }
      await this.completeRefund(transaction, reservation.refundId, amountMinor, textValue(payload.id))
      return { data: { ...(input.data || {}), refundId: reservation.refundId, providerRefundId: payload.id, status: "succeeded" } }
    } catch (error) {
      if (providerCallStarted) {
        await this.markRefundUnknown(reservation.refundId, textValue(error instanceof Error ? error.message : "Stripe refund result unknown")).catch(() => undefined)
      } else {
        await this.failRefund(transaction, reservation.refundId, amountMinor, textValue(error instanceof Error ? error.message : "Stripe refund could not be started")).catch(() => undefined)
      }
      throw error
    }
  }
}

export default StripePaymentProviderService
