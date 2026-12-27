import { createHmac } from "node:crypto"
import { getEnabledPaymentProviderConfig, getPaymentProviderEventStatus, recordPaymentProviderEvent } from "../../../lib/popitry-payment-provider-config"
import { getPopitryDb } from "../../../lib/popitry-db"
import { popitryPaymentProviderServices } from "../service"

jest.mock("../../../lib/popitry-payment-provider-config", () => ({
  getEnabledPaymentProviderConfig: jest.fn(),
  getPaymentProviderEventStatus: jest.fn(),
  recordPaymentProviderEvent: jest.fn(),
}))
jest.mock("../../../lib/popitry-db", () => ({
  getPopitryDb: jest.fn(),
}))

const mockedGetConfig = getEnabledPaymentProviderConfig as jest.Mock
const mockedGetEventStatus = getPaymentProviderEventStatus as jest.Mock
const mockedRecordEvent = recordPaymentProviderEvent as jest.Mock
const mockedGetDb = getPopitryDb as jest.Mock
const [IyzicoProvider, PaytrProvider] = popitryPaymentProviderServices as any[]

function testIdentityNumber() {
  const firstNine = "100000000"
  const digits = firstNine.split("").map(Number)
  const odd = digits[0] + digits[2] + digits[4] + digits[6] + digits[8]
  const even = digits[1] + digits[3] + digits[5] + digits[7]
  const tenth = ((odd * 7 - even) % 10 + 10) % 10
  const eleventh = (digits.reduce((sum, digit) => sum + digit, 0) + tenth) % 10
  return firstNine + String(tenth) + String(eleventh)
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("Popitry dynamic payment providers", () => {
  const originalFetch = global.fetch
  const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn() }

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.BACKEND_URL = "https://api.popitry.test"
    process.env.STOREFRONT_URL = "https://shop.popitry.test"
    global.fetch = jest.fn() as any
  })

  afterAll(() => {
    global.fetch = originalFetch
  })

  test("iyzico checkout uses server session data and does not persist the buyer TCKN", async () => {
    mockedGetConfig.mockResolvedValue({
      mode: "test",
      baseUrl: "https://sandbox-api.iyzipay.com",
      credentials: { apiKey: "sandbox-api-key", secretKey: "sandbox-secret-key" },
      publicConfig: {},
      version: 1,
    })
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({
      status: "success",
      token: "iyzico-checkout-token",
      paymentPageUrl: "https://sandbox.iyzico.test/checkout",
    }))

    const provider = new IyzicoProvider({ logger }, {})
    const identityNumber = testIdentityNumber()
    const result = await provider.initiatePayment({
      amount: 10,
      currency_code: "TRY",
      data: { session_id: "payses_test_iyzico", identity_number: identityNumber, customer_ip: "127.0.0.1" },
      context: {
        customer: {
          id: "cus_test",
          first_name: "Test",
          last_name: "Buyer",
          email: "buyer@example.com",
          phone: "05551234567",
          billing_address: {
            address_1: "Test Sokak 1",
            city: "Istanbul",
            country_code: "tr",
            postal_code: "34000",
          },
        },
      },
    } as any)

    expect(result.id).toBe("iyzico-checkout-token")
    expect(result.data.paymentPageUrl).toBe("https://sandbox.iyzico.test/checkout")
    expect(result.data.identity_number).toBeNull()
    expect(result.data.identityNumber).toBeNull()
    expect(result.data.customer_ip).toBeNull()

    const [, request] = (global.fetch as jest.Mock).mock.calls[0]
    const payload = JSON.parse(request.body)
    expect(payload.buyer.identityNumber).toBe(identityNumber)
    expect(payload.buyer.gsmNumber).toBe("+905551234567")
    expect(payload.buyer.country).toBe("Turkey")
    expect(payload.conversationId).toBe("payses_test_iyzico")
    expect(payload.callbackUrl).toBe("https://api.popitry.test/hooks/iyzico")
  })

  test("iyzico authorization verifies provider status, fraud, currency and amount", async () => {
    mockedGetConfig.mockResolvedValue({
      mode: "test",
      credentials: { apiKey: "sandbox-api-key", secretKey: "sandbox-secret-key" },
      publicConfig: {},
    })
    mockedGetEventStatus.mockResolvedValue(null)
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({
      status: "success",
      paymentStatus: "SUCCESS",
      fraudStatus: 1,
      paidPrice: "10.00",
      currency: "TRY",
      paymentId: "iyzico-payment-id",
      itemTransactions: [{ paymentTransactionId: "iyzico-tx-id" }],
    }))

    const provider = new IyzicoProvider({ logger }, {})
    const result = await provider.authorizePayment({
      data: { token: "iyzico-token", conversationId: "payses_test", amount: "10.00" },
    } as any)

    expect(result.status).toBe("authorized")
    expect(result.data.paymentId).toBe("iyzico-payment-id")
    expect(result.data.itemTransactions[0].paymentTransactionId).toBe("iyzico-tx-id")
  })

  test("PayTR checkout creates a test iframe token and keeps the customer IP out of stored session data", async () => {
    mockedGetConfig.mockResolvedValue({
      mode: "test",
      credentials: { merchantId: "123456", merchantKey: "merchant-key-test", merchantSalt: "merchant-salt-test" },
      publicConfig: { maxInstallments: 6 },
    })
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({ status: "success", token: "paytr-iframe-token" }))

    const provider = new PaytrProvider({ logger }, {})
    const result = await provider.initiatePayment({
      amount: 10,
      currency_code: "TRY",
      data: { session_id: "payses_test_paytr", customer_ip: "8.8.8.8" },
      context: {
        customer: {
          first_name: "Test",
          last_name: "Buyer",
          email: "buyer@example.com",
          phone: "05551234567",
          billing_address: { address_1: "Test Sokak 1", phone: "05551234567" },
        },
      },
    } as any)

    expect(result.id).toBe("paysestestpaytr")
    expect(result.data.paytr_iframe_url).toBe("https://www.paytr.com/odeme/guvenli/paytr-iframe-token")
    expect(result.data.paytr_total_amount).toBe("1000")
    expect(result.data.customer_ip).toBeNull()

    const [, request] = (global.fetch as jest.Mock).mock.calls[0]
    const form = new URLSearchParams(request.body.toString())
    expect(form.get("merchant_id")).toBe("123456")
    expect(form.get("test_mode")).toBe("1")
    expect(form.get("merchant_oid")).toBe("paysestestpaytr")
    expect(form.get("payment_amount")).toBe("1000")
    expect(form.get("paytr_token")).not.toContain("merchant-key-test")
  })

  test("iyzico webhook maps the signed token to the stored session and records it idempotently", async () => {
    mockedGetConfig.mockResolvedValue({
      mode: "test",
      credentials: { apiKey: "sandbox-api-key", secretKey: "sandbox-secret-key" },
      publicConfig: {},
    })
    mockedGetDb.mockReturnValue({
      query: jest.fn().mockResolvedValue({
        rows: [{
          id: "payses_iyzico_webhook",
          amount: "10.00",
          currency_code: "TRY",
          data: { token: "iyzico-webhook-token" },
        }],
      }),
    })
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({
      status: "success",
      paymentStatus: "SUCCESS",
      fraudStatus: 1,
      paidPrice: "10.00",
      currency: "TRY",
    }))

    const provider = new IyzicoProvider({ logger }, {})
    const result = await provider.getWebhookActionAndData({
      data: { token: "iyzico-webhook-token" },
      rawData: "",
      headers: {},
    } as any)

    expect(result.action).toBe("captured")
    expect(result.data.session_id).toBe("payses_iyzico_webhook")
    expect(mockedRecordEvent).toHaveBeenCalledWith(
      "iyzico",
      "iyzico-webhook-token:SUCCESS:1:10.00",
      "payses_iyzico_webhook",
      "payment",
      "verified",
      expect.any(String),
    )
  })

  test("PayTR webhook is accepted only with a valid provider hash and matching session amount", async () => {
    const merchantId = "123456"
    const merchantKey = "merchant-key-test"
    const merchantSalt = "merchant-salt-test"
    const merchantOid = "paysestestpaytr"
    const status = "success"
    const totalAmount = "1000"
    const hash = createHmac("sha256", merchantKey)
      .update(merchantOid + merchantSalt + status + totalAmount, "utf8")
      .digest("base64")
    mockedGetConfig.mockResolvedValue({
      mode: "test",
      credentials: { merchantId, merchantKey, merchantSalt },
      publicConfig: {},
    })
    mockedGetDb.mockReturnValue({
      query: jest.fn().mockResolvedValue({
        rows: [{ id: "payses_test_paytr", amount: "10.00", currency_code: "TRY" }],
      }),
    })

    const provider = new PaytrProvider({ logger }, {})
    const result = await provider.getWebhookActionAndData({
      data: { merchant_oid: merchantOid, status, total_amount: totalAmount, hash },
      rawData: "",
      headers: {},
    } as any)

    expect(result.action).toBe("captured")
    expect(result.data.session_id).toBe("payses_test_paytr")
    expect(mockedRecordEvent).toHaveBeenCalledWith(
      "paytr",
      "paysestestpaytr:success:1000",
      "payses_test_paytr",
      "payment",
      "verified",
      expect.any(String),
    )
  })

  test("PayTR authorization requires a verified callback event", async () => {
    mockedGetEventStatus.mockResolvedValue("verified")
    const provider = new PaytrProvider({ logger }, {})
    const result = await provider.authorizePayment({
      data: {
        session_id: "payses_test_paytr",
        paytr_merchant_oid: "paysestestpaytr",
        paytr_total_amount: "1000",
      },
    } as any)

    expect(result.status).toBe("authorized")
    expect(result.data.paytr_webhook_verified).toBe(true)
    expect(mockedGetEventStatus).toHaveBeenCalledWith("paytr", "paysestestpaytr:success:1000", "payses_test_paytr")
  })
})
