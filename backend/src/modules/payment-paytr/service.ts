import { createHash, createHmac, randomUUID } from "node:crypto"
import { BigNumber } from "@medusajs/framework/utils"
import type {
  InitiatePaymentInput, InitiatePaymentOutput, ProviderWebhookPayload,
  RefundPaymentInput, RefundPaymentOutput, WebhookActionResult,
} from "@medusajs/framework/types"
import { getPopitryDb } from "../../lib/popitry-db"
import { parsePopitryWebhookBody } from "../../lib/popitry-webhook-body"
import { createPaytrToken, verifyPaytrCallback } from "../../lib/popitry-payment-signatures"
import { PopitryPaymentProviderBase, PopitryPaymentTransaction } from "../popitry-payment-providers/base"

function textValue(value: unknown) {
  return String(value ?? "").trim()
}

function getAddress(data: Record<string, unknown>, customer: Record<string, unknown>) {
  const billing = (data.billingAddress || data.billing_address || customer.billing_address || {}) as Record<string, unknown>
  const shipping = (data.shippingAddress || data.shipping_address || {}) as Record<string, unknown>
  const source = Object.keys(billing).length ? billing : shipping
  const address = [source.address_1, source.address_2, source.address, source.street].map(textValue).filter(Boolean).join(" ")
  const city = textValue(source.city)
  if (!address || !city) throw new Error("PayTR için müşteri fatura adresi ve şehir bilgisi gereklidir.")
  return address + ", " + city + ", " + textValue(source.country || source.country_code || "Türkiye")
}

function buildBasket(data: Record<string, unknown>, amount: string) {
  const rows = Array.isArray(data.basketItems) ? data.basketItems : []
  if (!rows.length) return Buffer.from(JSON.stringify([["Popitry Order", amount, 1]])).toString("base64")
  const basket = rows.map((item) => {
    const row = item as Record<string, unknown>
    const name = textValue(row.name || row.title || "Popitry Product").slice(0, 100)
    const quantity = Math.max(1, Math.min(99, Math.floor(Number(row.quantity || 1))))
    const lineTotal = Number(row.lineTotal || row.total || (Number(row.price || 0) * quantity))
    if (!Number.isFinite(lineTotal) || lineTotal <= 0) throw new Error("PayTR sepet kaleminin fiyatı geçersiz.")
    return [name, lineTotal.toFixed(2), quantity]
  })
  return Buffer.from(JSON.stringify(basket)).toString("base64")
}

class PaytrPaymentProviderService extends PopitryPaymentProviderBase {
  static identifier = "paytr"

  constructor(container: Record<string, unknown>, _options: Record<string, unknown> = {}) {
    super(container, "paytr")
  }

  static validateOptions() {}

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await this.loadConfig(undefined, true)
    if (String(input.currency_code).toUpperCase() !== "TRY") {
      throw new Error("PayTR sağlayıcısı şu anda yalnızca TRY para birimini destekliyor.")
    }
    const sessionId = this.getSessionId(input)
    const amountMinor = this.amountMinor(input.amount)
    const amount = this.majorAmount(amountMinor)
    const data = (input.data || {}) as Record<string, unknown>
    const customer = (input.context?.customer || {}) as Record<string, unknown>
    const userIp = textValue(data.ip)
    if (!userIp) throw new Error("PayTR ödeme güvenliği için sunucu tarafından alınan müşteri IP adresi gereklidir.")
    const email = textValue(customer.email || data.email)
    const name = [customer.first_name, customer.last_name].map(textValue).filter(Boolean).join(" ") || textValue(data.userName)
    const phone = textValue(customer.phone || data.phone)
    const address = getAddress(data, customer)
    if (!email || !name || !phone) throw new Error("PayTR için müşteri adı, e-posta ve telefon bilgileri gereklidir.")

    const storeUrl = (process.env.POPITRY_STORE_URL || "").replace(/\/$/, "")
    if (!storeUrl.startsWith("https://")) throw new Error("POPITRY_STORE_URL public HTTPS olmalıdır.")
    const backendUrl = (process.env.BACKEND_URL || "").replace(/\/$/, "")
    if (!backendUrl.startsWith("https://")) throw new Error("BACKEND_URL public HTTPS olmalıdır.")

    const merchantOid = this.newReference("P")
    const userBasket = buildBasket(data, amount)
    const paymentAmount = String(amountMinor)
    const noInstallment = String(data.noInstallment ?? "0")
    const maxInstallment = String(data.maxInstallment ?? "0")
    const currency = "TL"
    const testMode = config.mode === "test" ? "1" : "0"
    const merchantId = config.credentials.merchantId
    const merchantKey = config.credentials.merchantKey
    const merchantSalt = config.credentials.merchantSalt
    const paytrToken = createPaytrToken({
      merchantId,
      userIp,
      merchantOid,
      email,
      paymentAmount,
      userBasket,
      noInstallment,
      maxInstallment,
      currency,
      testMode,
      merchantKey,
      merchantSalt,
    })

    const db = getPopitryDb()
    const transaction = await this.createTransaction({
      providerReference: merchantOid,
      sessionId,
      amountMinor,
      mode: config.mode,
      customerIp: userIp,
    })

    const form = new URLSearchParams({
      merchant_id: merchantId,
      user_ip: userIp,
      merchant_oid: merchantOid,
      email,
      payment_amount: paymentAmount,
      paytr_token: paytrToken,
      user_basket: userBasket,
      debug_on: "0",
      no_installment: noInstallment,
      max_installment: maxInstallment,
      user_name: name,
      user_address: address,
      user_phone: phone,
      merchant_ok_url: storeUrl + "/payment/result?provider=paytr&status=success",
      merchant_fail_url: storeUrl + "/payment/result?provider=paytr&status=failure",
      timeout_limit: "30",
      currency,
      test_mode: testMode,
      lang: "tr",
    })

    try {
      const response = await fetch("https://www.paytr.com/odeme/api/get-token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(20_000),
      })
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || payload.status !== "success" || typeof payload.token !== "string") {
        await this.markTransactionFailed(transaction, textValue(payload.reason || payload.msg || "PayTR token request failed"))
        throw new Error(textValue(payload.reason || payload.msg || "PayTR ödeme oturumu oluşturulamadı."))
      }
      return {
        id: merchantOid,
        status: "pending",
        data: {
          provider: "paytr",
          providerReference: merchantOid,
          merchantOid,
          sessionId,
          iframeToken: payload.token,
          checkoutUrl: "https://www.paytr.com/odeme/guvenli/" + payload.token,
          callbackUrl: backendUrl + "/hooks/payment/paytr_paytr",
          amountMinor,
          currency: "TRY",
          mode: config.mode,
        },
      }
    } catch (error) {
      await db.query(
        "update public.popitry_payment_transactions set status = 'failed', updated_at = now() where id = $1 and status = 'pending'",
        [transaction.id],
      ).catch(() => undefined)
      throw error
    }
  }

  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const body = parsePopitryWebhookBody(payload.data, payload.rawData, payload.headers)
    const merchantOid = textValue(body.merchant_oid)
    const status = textValue(body.status).toLowerCase()
    const totalAmount = textValue(body.total_amount)
    const receivedHash = textValue(body.hash)
    if (!merchantOid || !status || !totalAmount || !receivedHash) return { action: "not_supported" }

    const db = getPopitryDb()
    const testResult = await db.query(
      "select * from public.popitry_payment_provider_tests where provider = 'paytr' and provider_reference = $1 limit 1",
      [merchantOid],
    )
    const test = testResult.rows[0]
    if (test) {
      if (test.status === "test_payment_verified") return { action: "not_supported" }
      const testConfig = await this.loadConfig(String(test.mode), false)
      const testValid = verifyPaytrCallback({
        merchantOid,
        merchantSalt: testConfig.credentials.merchantSalt,
        status,
        totalAmount,
        merchantKey: testConfig.credentials.merchantKey,
        receivedHash,
      })
      if (!testValid) throw new Error("PayTR test callback signature is invalid.")
      const testEventId = createHash("sha256").update(["paytr-test", merchantOid, status, totalAmount, receivedHash].join(":")).digest("hex")
      const testRaw = Buffer.isBuffer(payload.rawData) ? payload.rawData : Buffer.from(String(payload.rawData || ""))
      await this.recordWebhookEvent(testEventId, merchantOid, createHash("sha256").update(testRaw).digest("hex"))
      if (status === "success" && Number(totalAmount) === Number(test.amount_minor)) {
        await db.query(
          "update public.popitry_payment_provider_tests set status = 'test_payment_verified', updated_at = now(), completed_at = now() where id = $1 and status = 'pending'",
          [test.id],
        )
        await db.query(
          "update public.popitry_payment_provider_configs set last_test_status = 'test_payment_verified', last_test_message = 'PayTR test ödemesi ve imzalı callback doğrulandı.', last_tested_at = now(), updated_at = now(), version = version + 1 where provider = 'paytr' and mode = $1",
          [test.mode],
        )
        await db.query(
          "insert into public.popitry_payment_provider_audit (provider, actor_id, action, mode, enabled, credential_changed) values ('paytr', 'provider:webhook', 'test_succeeded', $1, false, false)",
          [test.mode],
        )
        await this.finishWebhookEvent(testEventId, "processed")
      } else {
        await db.query(
          "update public.popitry_payment_provider_tests set status = 'failed', failure_code = 'PAYMENT_FAILED', failure_message = 'PayTR test payment failed or amount mismatched', updated_at = now(), completed_at = now() where id = $1 and status = 'pending'",
          [test.id],
        )
        await db.query(
          "update public.popitry_payment_provider_configs set last_test_status = 'failed', last_test_message = 'PayTR test ödemesi başarısız veya tutar uyuşmadı.', last_tested_at = now(), updated_at = now(), version = version + 1 where provider = 'paytr' and mode = $1",
          [test.mode],
        )
        await this.finishWebhookEvent(testEventId, "failed", "PayTR test payment failed or amount mismatched")
      }
      return { action: "not_supported" }
    }

    const transaction = await this.findTransaction({ providerReference: merchantOid })
    if (!transaction) return { action: "not_supported" }
    if (transaction.status === "paid") return this.webhookResult(transaction)

    const config = await this.loadConfig(transaction.mode, false)
    const validHash = verifyPaytrCallback({
      merchantOid,
      merchantSalt: config.credentials.merchantSalt,
      status,
      totalAmount,
      merchantKey: config.credentials.merchantKey,
      receivedHash,
    })
    if (!validHash) throw new Error("PayTR callback signature is invalid.")

    const raw = Buffer.isBuffer(payload.rawData) ? payload.rawData : Buffer.from(String(payload.rawData || ""))
    const payloadHash = createHash("sha256").update(raw).digest("hex")
    const eventId = createHash("sha256").update([merchantOid, status, totalAmount, receivedHash].join(":")).digest("hex")
    await this.recordWebhookEvent(eventId, merchantOid, payloadHash)

    if (status !== "success" || Number(totalAmount) !== Number(transaction.amount_minor)) {
      await this.markTransactionFailed(transaction)
      await this.finishWebhookEvent(eventId, "failed", "PayTR status or amount did not match the transaction")
      return {
        action: "failed",
        data: {
          session_id: transaction.medusa_session_id,
          amount: new BigNumber(transaction.amount_minor / 100),
        },
      }
    }

    const paid = await this.markTransactionPaid(transaction, merchantOid)
    await this.finishWebhookEvent(eventId, "processed")
    return this.webhookResult(paid)
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.context?.session_id)
    if (!transaction || !["paid", "partially_refunded", "refunded"].includes(transaction.status)) {
      throw new Error("PayTR iadesi için başarılı ödeme kaydı bulunamadı.")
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
      const returnAmount = this.majorAmount(amountMinor)
      const merchantId = config.credentials.merchantId
      const merchantOid = transaction.provider_reference
      const paytrToken = createHmac("sha256", config.credentials.merchantKey)
        .update(merchantId + merchantOid + returnAmount + config.credentials.merchantSalt)
        .digest("base64")
      const referenceNo = idempotencyKey.replace(/[^a-z0-9]/gi, "").slice(0, 64)
      const form = new URLSearchParams({
        merchant_id: merchantId,
        merchant_oid: merchantOid,
        return_amount: returnAmount,
        paytr_token: paytrToken,
        reference_no: referenceNo,
      })
      providerCallStarted = true
      const response = await fetch("https://www.paytr.com/odeme/iade", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(30_000),
      })
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok || payload.status !== "success") {
        const message = textValue(payload.err_msg || payload.err_no || "PayTR refund failed")
        await this.failRefund(transaction, reservation.refundId, amountMinor, message)
        throw new Error(message)
      }
      await this.completeRefund(transaction, reservation.refundId, amountMinor, textValue(payload.reference_no || payload.merchant_oid))
      return { data: { ...(input.data || {}), refundId: reservation.refundId, providerRefundId: payload.reference_no || null, status: "succeeded" } }
    } catch (error) {
      if (providerCallStarted) {
        await this.markRefundUnknown(reservation.refundId, textValue(error instanceof Error ? error.message : "PayTR refund result unknown")).catch(() => undefined)
      } else {
        await this.failRefund(transaction, reservation.refundId, amountMinor, textValue(error instanceof Error ? error.message : "PayTR refund could not be started")).catch(() => undefined)
      }
      throw error
    }
  }
}

export default PaytrPaymentProviderService

