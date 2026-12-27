import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { isIP } from "node:net"
import {
  AbstractPaymentProvider,
  BigNumber,
  MedusaError,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils"
import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  Logger,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import { getPopitryDb } from "../../lib/popitry-db"
import {
  getEnabledPaymentProviderConfig,
  getPaymentProviderEventStatus,
  recordPaymentProviderEvent,
} from "../../lib/popitry-payment-provider-config"

type ProviderOptions = Record<string, never>
type ProviderData = Record<string, any>

function amountText(value: unknown): string {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Ödeme tutarı geçersiz.")
  }
  return amount.toFixed(2)
}

function safeIp(value: unknown): string {
  const ip = String(value || "").trim().replace(/^::ffff:/, "")
  const version = isIP(ip)
  let isPrivate = !version
  if (version === 4) {
    const parts = ip.split(".").map(Number)
    isPrivate =
      parts[0] === 0 || parts[0] === 10 || parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) || parts[0] >= 224
  } else if (version === 6) {
    isPrivate = ip === "::1" || /^fc|^fd|^fe80/i.test(ip)
  }
  if (isPrivate) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Ödeme için müşteri genel IP adresi alınamadı.")
  }
  return ip
}

function validTurkishIdentity(value: string): boolean {
  if (!/^\d{11}$/.test(value) || value[0] === "0") return false
  const digits = value.split("").map(Number)
  const odd = digits[0] + digits[2] + digits[4] + digits[6] + digits[8]
  const even = digits[1] + digits[3] + digits[5] + digits[7]
  return ((odd * 7 - even) % 10 + 10) % 10 === digits[9] &&
    digits.slice(0, 10).reduce((sum, digit) => sum + digit, 0) % 10 === digits[10]
}

function normalizedBaseUrl(value: string, name: string): string {
  try {
    const url = new URL(value)
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1"
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("invalid protocol")
    return url.origin
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `${name} (HTTPS) yapılandırılmalı.`)
  }
}

function storefrontUrl(): string {
  const value = process.env.STOREFRONT_URL || (process.env.STORE_CORS || "").split(",")[0].trim()
  return normalizedBaseUrl(value, "STOREFRONT_URL")
}

function backendUrl(): string {
  const value = process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || ""
  return normalizedBaseUrl(value, "BACKEND_URL")
}

function normalizeTurkishPhone(value: string): string {
  const digits = value.replace(/\D/g, "")
  if (digits.startsWith("90")) return "+" + digits
  if (digits.startsWith("0")) return "+9" + digits
  if (digits.startsWith("5")) return "+90" + digits
  return value
}

function formBody(data: Record<string, string>): URLSearchParams {
  return new URLSearchParams(data)
}

function parseFormPayload(payload: ProviderWebhookPayload["payload"]): Record<string, string> {
  const data = (payload.data || {}) as Record<string, unknown>
  const result: Record<string, string> = Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, String(value ?? "")]),
  )
  if (Object.keys(result).length === 0 && payload.rawData) {
    const raw = Buffer.isBuffer(payload.rawData)
      ? payload.rawData.toString("utf8")
      : String(payload.rawData)
    for (const [key, value] of new URLSearchParams(raw).entries()) result[key] = value
  }
  return result
}

async function iyzicoRequest(
  mode: "test" | "live",
  credentials: Record<string, string>,
  path: string,
  payload: Record<string, unknown>,
) {
  const apiKey = String(credentials.apiKey || "")
  const secretKey = String(credentials.secretKey || "")
  const baseUrl = mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com"
  const body = JSON.stringify(payload)
  const randomKey = `${Date.now()}${randomUUID().replace(/-/g, "").slice(0, 12)}`
  const signature = createHmac("sha256", secretKey).update(randomKey + path + body, "utf8").digest("hex")
  const authorization = "IYZWSv2 " + Buffer.from(
    `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`,
    "utf8",
  ).toString("base64")
  const response = await fetch(baseUrl + path, {
    method: "POST",
    headers: {
      authorization,
      "x-iyzi-rnd": randomKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body,
    signal: AbortSignal.timeout(20000),
  })
  const result = await response.json().catch(() => ({})) as Record<string, any>
  if (!response.ok) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `iyzico API HTTP ${response.status}: ${String(result.errorMessage || "request failed").slice(0, 160)}`)
  }
  return result
}

async function getPaymentSession(sessionId: string) {
  const db = getPopitryDb()
  const result = await db.query(
    `select id, amount, currency_code, data
       from public.payment_session
      where id = $1
      limit 1`,
    [sessionId],
  )
  return result.rows[0] as { id: string; amount: string | number; currency_code: string; data: ProviderData } | undefined
}

function webhookResult(action: string, sessionId: string, amount: unknown): WebhookActionResult {
  return {
    action: action as any,
    data: { session_id: sessionId, amount: new BigNumber(amount as any) },
  }
}

class IyzicoPaymentProviderService extends AbstractPaymentProvider<ProviderOptions> {
  static identifier = "iyzico"
  protected logger_?: Logger

  constructor(container: Record<string, unknown>, options: ProviderOptions) {
    super(container, options)
    this.logger_ = container.logger as Logger | undefined
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await getEnabledPaymentProviderConfig("iyzico")
    const data = (input.data || {}) as ProviderData
    const customer = input.context?.customer as any
    const billing = customer?.billing_address || {}
    const sessionId = String(data.session_id || "")
    if (!sessionId) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Medusa payment session ID missing.")

    const identityNumber = String(data.identity_number || data.identityNumber || "")
    if (!validTurkishIdentity(identityNumber)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "iyzico için geçerli 11 haneli T.C. kimlik numarası ödeme isteğine eklenmeli.")
    }

    const firstName = String(customer?.first_name || billing.first_name || "").trim()
    const lastName = String(customer?.last_name || billing.last_name || "").trim()
    const email = String(customer?.email || "").trim()
    const phone = normalizeTurkishPhone(String(customer?.phone || billing.phone || "").trim())
    const address = String(billing.address_1 || "").trim()
    const city = String(billing.city || "").trim()
    const countryCode = String(billing.country_code || "tr").toUpperCase()
    const country = countryCode === "TR" ? "Turkey" : countryCode
    const zipCode = String(billing.postal_code || "00000")
    const ip = String(data.customer_ip || "127.0.0.1")
    if (!firstName || !lastName || !email || !phone || !address || !city) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "iyzico ödemesi için ad, soyad, e-posta, telefon ve fatura adresi zorunlu.")
    }
    if (String(input.currency_code).toUpperCase() !== "TRY") {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "iyzico şu anda yalnızca TRY ödemeleri için etkin.")
    }

    const amount = amountText(input.amount)
    const callbackUrl = backendUrl() + "/hooks/iyzico"
    const payload = {
      locale: "tr",
      conversationId: sessionId,
      price: amount,
      paidPrice: amount,
      currency: "TRY",
      basketId: sessionId,
      paymentGroup: "PRODUCT",
      callbackUrl,
      enabledInstallments: Array.isArray(config.publicConfig.enabledInstallments)
        ? config.publicConfig.enabledInstallments
        : [1, 2, 3, 6, 9, 12],
      buyer: {
        id: String(customer?.id || sessionId),
        name: firstName,
        surname: lastName,
        gsmNumber: phone,
        email,
        identityNumber,
        registrationAddress: address,
        ip,
        city,
        country,
        zipCode,
      },
      shippingAddress: {
        contactName: `${firstName} ${lastName}`,
        city,
        country,
        address,
        zipCode,
      },
      billingAddress: {
        contactName: `${firstName} ${lastName}`,
        city,
        country,
        address,
        zipCode,
      },
      basketItems: [{
        id: sessionId,
        name: "Popitry Marketplace Order",
        category1: "Marketplace",
        itemType: "PHYSICAL",
        price: amount,
      }],
    }
    const response = await iyzicoRequest(config.mode, config.credentials, "/payment/iyzipos/checkoutform/initialize/auth/ecom", payload)
    if (String(response.status || "").toLowerCase() !== "success" || !response.token || !response.paymentPageUrl) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(response.errorMessage || "iyzico checkout başlatılamadı."))
    }
    return {
      id: String(response.token),
      data: {
        provider: "iyzico",
        session_id: sessionId,
        token: String(response.token),
        paymentPageUrl: String(response.paymentPageUrl),
        conversationId: sessionId,
        amount,
        currency_code: "TRY",
        status: "pending",
        identity_number: null,
        identityNumber: null,
        customer_ip: null,
      },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const data = (input.data || {}) as ProviderData
    if (!data.token || !data.conversationId) {
      return { status: PaymentSessionStatus.REQUIRES_MORE, data }
    }
    const eventKey = `${String(data.token)}:SUCCESS:1:${amountText(data.amount)}`
    const eventStatus = await getPaymentProviderEventStatus("iyzico", eventKey, String(data.conversationId))
    if (eventStatus === "verified") {
      return { status: PaymentSessionStatus.AUTHORIZED, data: { ...data, status: "authorized" } }
    }
    if (eventStatus === "rejected") {
      return { status: PaymentSessionStatus.ERROR, data: { ...data, status: "failed" } }
    }
    const config = await getEnabledPaymentProviderConfig("iyzico")
    const detail = await iyzicoRequest(config.mode, config.credentials, "/payment/iyzipos/checkoutform/auth/ecom/detail", {
      locale: "tr",
      conversationId: String(data.conversationId),
      token: String(data.token),
    })
    const paid = String(detail.status || "").toLowerCase() === "success" &&
      String(detail.paymentStatus || "").toUpperCase() === "SUCCESS" && Number(detail.fraudStatus) === 1
    const amountMatches = Math.abs(Number(detail.paidPrice) - Number(data.amount)) < 0.01
    if (!paid || !amountMatches || String(detail.currency || "").toUpperCase() !== "TRY") {
      return { status: PaymentSessionStatus.REQUIRES_MORE, data: { ...data, provider_status: String(detail.paymentStatus || "pending") } }
    }
    return {
      status: PaymentSessionStatus.AUTHORIZED,
      data: {
        ...data,
        status: "authorized",
        paymentId: String(detail.paymentId || ""),
        itemTransactions: Array.isArray(detail.itemTransactions) ? detail.itemTransactions : [],
        paidPrice: String(detail.paidPrice),
        currency_code: "TRY",
      },
    }
  }

  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return { data: { ...(input.data || {}), status: "captured", captured_at: new Date().toISOString() } }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const data = (input.data || {}) as ProviderData
    const transaction = Array.isArray(data.itemTransactions) ? data.itemTransactions[0] : null
    const paymentTransactionId = String(transaction?.paymentTransactionId || "")
    if (!paymentTransactionId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "iyzico iade işlemi için paymentTransactionId bulunamadı.")
    }
    const config = await getEnabledPaymentProviderConfig("iyzico")
    const price = amountText(input.amount)
    const result = await iyzicoRequest(config.mode, config.credentials, "/payment/refund", {
      locale: "tr",
      conversationId: `popitry-refund-${randomUUID()}`,
      paymentTransactionId,
      price,
      currency: "TRY",
      ip: String(data.customer_ip || "127.0.0.1"),
    })
    if (String(result.status || "").toLowerCase() !== "success") {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(result.errorMessage || "iyzico iade işlemi başarısız."))
    }
    return { data: { ...data, refundId: String(result.paymentId || result.paymentTransactionId || ""), refundStatus: "success", refunded_at: new Date().toISOString() } }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const data = (input.data || {}) as ProviderData
    if (!data.paymentId) return { data: { ...data, status: "canceled" } }
    const config = await getEnabledPaymentProviderConfig("iyzico")
    const result = await iyzicoRequest(config.mode, config.credentials, "/payment/cancel", {
      locale: "tr",
      conversationId: `popitry-cancel-${randomUUID()}`,
      paymentId: String(data.paymentId),
      ip: String(data.customer_ip || "127.0.0.1"),
    })
    if (String(result.status || "").toLowerCase() !== "success") {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(result.errorMessage || "iyzico ödeme iptali başarısız."))
    }
    return { data: { ...data, status: "canceled", canceled_at: new Date().toISOString() } }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data || {} }
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: input.data || {} }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    return { data: input.data || {} }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const data = (input.data || {}) as ProviderData
    if (data.status === "captured") return { status: PaymentSessionStatus.CAPTURED, data }
    if (data.status === "authorized") return { status: PaymentSessionStatus.AUTHORIZED, data }
    if (data.status === "canceled") return { status: PaymentSessionStatus.CANCELED, data }
    if (!data.token || !data.conversationId) return { status: PaymentSessionStatus.PENDING, data }
    const config = await getEnabledPaymentProviderConfig("iyzico")
    const detail = await iyzicoRequest(config.mode, config.credentials, "/payment/iyzipos/checkoutform/auth/ecom/detail", {
      locale: "tr",
      conversationId: String(data.conversationId),
      token: String(data.token),
    })
    const paid = String(detail.status || "").toLowerCase() === "success" &&
      String(detail.paymentStatus || "").toUpperCase() === "SUCCESS" &&
      Number(detail.fraudStatus) === 1 &&
      String(detail.currency || "").toUpperCase() === "TRY" &&
      Math.abs(Number(detail.paidPrice) - Number(data.amount)) < 0.01
    if (paid) return { status: PaymentSessionStatus.CAPTURED, data: { ...data, status: "captured" } }
    if (
      String(detail.paymentStatus || "").toUpperCase() === "FAILURE" ||
      (String(detail.paymentStatus || "").toUpperCase() === "SUCCESS" && Number(detail.fraudStatus) !== 1)
    ) {
      return { status: PaymentSessionStatus.ERROR, data: { ...data, status: "failed" } }
    }
    return { status: PaymentSessionStatus.PENDING, data }
  }

  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const body = (payload.data || {}) as Record<string, unknown>
    const raw = payload.rawData ? Buffer.from(payload.rawData as any).toString("utf8") : ""
    const token = String(body.token || new URLSearchParams(raw).get("token") || "")
    if (!token) return webhookResult(PaymentActions.NOT_SUPPORTED, "", 0)
    try {
      const config = await getEnabledPaymentProviderConfig("iyzico")
      const detail = await iyzicoRequest(config.mode, config.credentials, "/payment/iyzipos/checkoutform/auth/ecom/detail", {
        locale: "tr",
        conversationId: String(body.conversationId || `popitry-webhook-${token}`),
        token,
      })
      const sessionId = String(detail.conversationId || body.conversationId || "")
      if (!sessionId) return webhookResult(PaymentActions.NOT_SUPPORTED, "", 0)
      const session = await getPaymentSession(sessionId)
      if (!session) return webhookResult(PaymentActions.NOT_SUPPORTED, sessionId, 0)
      const amount = new BigNumber(session.amount)
      const valid =
        String(detail.status || "").toLowerCase() === "success" &&
        String(detail.paymentStatus || "").toUpperCase() === "SUCCESS" &&
        Number(detail.fraudStatus) === 1 &&
        String(detail.currency || "").toUpperCase() === String(session.currency_code).toUpperCase() &&
        Math.abs(Number(detail.paidPrice) - Number(session.amount)) < 0.01
      await recordPaymentProviderEvent(
        "iyzico",
        `${token}:${String(detail.paymentStatus || "").toUpperCase()}:${String(detail.fraudStatus || "")}:${Number(detail.paidPrice || 0).toFixed(2)}`,
        sessionId,
        "payment",
        valid ? "verified" : "rejected",
        [token, sessionId, String(detail.paymentStatus || ""), String(detail.paidPrice || ""), String(detail.currency || ""), String(detail.fraudStatus || "")].join("|"),
      )
      if (!valid) return webhookResult(PaymentActions.FAILED, sessionId, amount)
      return webhookResult(PaymentActions.SUCCESSFUL, sessionId, amount)
    } catch (error) {
      this.logger_?.error("[iyzico webhook] verification failed", error)
      return webhookResult(PaymentActions.FAILED, "", 0)
    }
  }
}

class PaytrPaymentProviderService extends AbstractPaymentProvider<ProviderOptions> {
  static identifier = "paytr"
  protected logger_?: Logger

  constructor(container: Record<string, unknown>, options: ProviderOptions) {
    super(container, options)
    this.logger_ = container.logger as Logger | undefined
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const config = await getEnabledPaymentProviderConfig("paytr")
    const data = (input.data || {}) as ProviderData
    const customer = input.context?.customer as any
    const sessionId = String(data.session_id || "")
    if (!sessionId) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Medusa payment session ID missing.")
    if (String(input.currency_code).toUpperCase() !== "TRY") {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "PayTR şu anda yalnızca TRY ödemeleri için etkin.")
    }
    const email = String(customer?.email || "").trim()
    const name = [customer?.first_name, customer?.last_name].filter(Boolean).join(" ").trim()
    const billing = customer?.billing_address || {}
    const address = String(billing.address_1 || "").trim()
    const phone = String(customer?.phone || billing.phone || "").trim()
    const userIp = safeIp(data.customer_ip)
    if (!email || !name || !address || !phone) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "PayTR için e-posta, ad soyad, adres ve telefon zorunlu.")
    }

    const merchantId = String(config.credentials.merchantId || "")
    const merchantKey = String(config.credentials.merchantKey || "")
    const merchantSalt = String(config.credentials.merchantSalt || "")
    const merchantOid = sessionId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 64)
    const paymentAmount = String(Math.round(Number(input.amount) * 100))
    const userBasket = Buffer.from(JSON.stringify([["Popitry Marketplace Order", amountText(input.amount), 1]])).toString("base64")
    const noInstallment = "0"
    const maxInstallment = String(config.publicConfig.maxInstallments || "12")
    const currency = "TL"
    const testMode = config.mode === "test" ? "1" : "0"
    const hashString = merchantId + userIp + merchantOid + email + paymentAmount + userBasket +
      noInstallment + maxInstallment + currency + testMode
    const token = createHmac("sha256", merchantKey).update(hashString + merchantSalt, "utf8").digest("base64")
    const store = storefrontUrl()
    const form = formBody({
      merchant_id: merchantId,
      user_ip: userIp,
      merchant_oid: merchantOid,
      email,
      payment_amount: paymentAmount,
      paytr_token: token,
      user_basket: userBasket,
      debug_on: "0",
      no_installment: noInstallment,
      max_installment: maxInstallment,
      user_name: name,
      user_address: address,
      user_phone: phone,
      merchant_ok_url: store + "/checkout?payment=success",
      merchant_fail_url: store + "/checkout?payment=failed",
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
    const result = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok || result.status !== "success" || !result.token) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(result.reason || result.err_msg || "PayTR ödeme oturumu oluşturulamadı."))
    }
    const iframeToken = String(result.token)
    return {
      id: merchantOid,
      data: {
        provider: "paytr",
        session_id: sessionId,
        paytr_merchant_oid: merchantOid,
        paytr_total_amount: paymentAmount,
        paytr_iframe_token: iframeToken,
        paytr_iframe_url: "https://www.paytr.com/odeme/guvenli/" + iframeToken,
        amount: amountText(input.amount),
        currency_code: "TRY",
        status: "pending",
        customer_ip: null,
      },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const data = (input.data || {}) as ProviderData
    const merchantOid = String(data.paytr_merchant_oid || "")
    const sessionId = String(data.session_id || "")
    const eventKey = `${merchantOid}:success:${String(data.paytr_total_amount || "")}`
    const eventStatus = merchantOid && sessionId
      ? await getPaymentProviderEventStatus("paytr", eventKey, sessionId)
      : null
    const failedEventStatus = merchantOid && sessionId
      ? await getPaymentProviderEventStatus("paytr", `${merchantOid}:failed:${String(data.paytr_total_amount || "")}`, sessionId)
      : null
    if (eventStatus === "verified") {
      return {
        status: PaymentSessionStatus.AUTHORIZED,
        data: { ...data, paytr_webhook_verified: true, paytr_status: "success", status: "authorized" },
      }
    }
    if (eventStatus === "rejected" || failedEventStatus === "rejected") {
      return { status: PaymentSessionStatus.ERROR, data: { ...data, paytr_status: "failed", status: "failed" } }
    }
    return { status: PaymentSessionStatus.REQUIRES_MORE, data }
  }

  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return { data: { ...(input.data || {}), status: "captured", captured_at: new Date().toISOString() } }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const data = (input.data || {}) as ProviderData
    const merchantOid = String(data.paytr_merchant_oid || "")
    if (!merchantOid) throw new MedusaError(MedusaError.Types.INVALID_DATA, "PayTR iade işlemi için merchant_oid bulunamadı.")
    const config = await getEnabledPaymentProviderConfig("paytr")
    const returnAmount = amountText(input.amount)
    const merchantId = String(config.credentials.merchantId || "")
    const merchantKey = String(config.credentials.merchantKey || "")
    const merchantSalt = String(config.credentials.merchantSalt || "")
    const hashString = merchantId + merchantOid + returnAmount + merchantSalt
    const token = createHmac("sha256", merchantKey).update(hashString, "utf8").digest("base64")
    const response = await fetch("https://www.paytr.com/odeme/iade", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: formBody({ merchant_id: merchantId, merchant_oid: merchantOid, return_amount: returnAmount, paytr_token: token }),
      signal: AbortSignal.timeout(20000),
    })
    const result = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok || result.status !== "success") {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(result.err_msg || "PayTR iade işlemi başarısız."))
    }
    return { data: { ...data, refund_status: "success", refund_reference: String(result.reference_no || ""), refunded_at: new Date().toISOString() } }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: { ...(input.data || {}), status: "canceled", canceled_at: new Date().toISOString() } }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data || {} }
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: input.data || {} }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    return { data: input.data || {} }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const data = (input.data || {}) as ProviderData
    if (data.paytr_status === "success" || data.status === "captured") return { status: PaymentSessionStatus.CAPTURED, data }
    if (data.status === "canceled") return { status: PaymentSessionStatus.CANCELED, data }
    const merchantOid = String(data.paytr_merchant_oid || "")
    const sessionId = String(data.session_id || "")
    const totalAmount = String(data.paytr_total_amount || "")
    if (merchantOid && sessionId && totalAmount) {
      const eventKey = `${merchantOid}:success:${totalAmount}`
      const eventStatus = await getPaymentProviderEventStatus("paytr", eventKey, sessionId)
      if (eventStatus === "verified") return { status: PaymentSessionStatus.CAPTURED, data: { ...data, paytr_status: "success" } }
      const failedEventStatus = await getPaymentProviderEventStatus("paytr", `${merchantOid}:failed:${totalAmount}`, sessionId)
      if (eventStatus === "rejected" || failedEventStatus === "rejected") {
        return { status: PaymentSessionStatus.ERROR, data: { ...data, paytr_status: "failed" } }
      }
    }
    return { status: PaymentSessionStatus.PENDING, data }
  }

  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const data = parseFormPayload(payload)
    const merchantOid = String(data.merchant_oid || "")
    const status = String(data.status || "")
    const totalAmount = String(data.total_amount || "")
    const receivedHash = String(data.hash || "")
    if (!merchantOid || !status || !totalAmount || !receivedHash) {
      return webhookResult(PaymentActions.NOT_SUPPORTED, "", 0)
    }
    try {
      const config = await getEnabledPaymentProviderConfig("paytr")
      const merchantKey = String(config.credentials.merchantKey || "")
      const merchantSalt = String(config.credentials.merchantSalt || "")
      const expected = createHmac("sha256", merchantKey)
        .update(merchantOid + merchantSalt + status + totalAmount, "utf8")
        .digest("base64")
      const received = Buffer.from(receivedHash)
      const expectedBytes = Buffer.from(expected)
      if (received.length !== expectedBytes.length || !timingSafeEqual(received, expectedBytes)) {
        return webhookResult(PaymentActions.NOT_SUPPORTED, "", 0)
      }

      const db = getPopitryDb()
      const sessionResult = await db.query(
        `select id, amount, currency_code
           from public.payment_session
          where data->>'paytr_merchant_oid' = $1
          limit 1`,
        [merchantOid],
      )
      const session = sessionResult.rows[0]
      if (!session) return webhookResult(PaymentActions.NOT_SUPPORTED, "", 0)
      const amount = new BigNumber(session.amount)
      const expectedTotal = Math.round(Number(session.amount) * 100)
      const valid = String(session.currency_code).toUpperCase() === "TRY" && expectedTotal === Number(totalAmount) && status === "success"
      await recordPaymentProviderEvent(
        "paytr",
        `${merchantOid}:${status}:${totalAmount}`,
        String(session.id),
        "payment",
        valid ? "verified" : "rejected",
        [merchantOid, status, totalAmount, receivedHash].join("|"),
      )
      if (!valid) return webhookResult(PaymentActions.FAILED, String(session.id), amount)
      return webhookResult(PaymentActions.SUCCESSFUL, String(session.id), amount)
    } catch (error) {
      this.logger_?.error("[PayTR webhook] verification failed", error)
      return webhookResult(PaymentActions.FAILED, "", 0)
    }
  }
}

export const popitryPaymentProviderServices = [
  IyzicoPaymentProviderService,
  PaytrPaymentProviderService,
]
