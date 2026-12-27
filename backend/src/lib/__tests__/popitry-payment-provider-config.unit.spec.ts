import { createHmac } from "node:crypto"
import {
  PAYMENT_PROVIDER_SPECS,
  providerBaseUrl,
  testPaymentProvider,
} from "../popitry-payment-provider-config"

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("Popitry payment provider configuration tests", () => {
  const originalFetch = global.fetch
  const originalBackendUrl = process.env.BACKEND_URL

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.BACKEND_URL = "https://api.popitry.test"
    global.fetch = jest.fn() as any
  })

  afterAll(() => {
    global.fetch = originalFetch
    if (originalBackendUrl === undefined) delete process.env.BACKEND_URL
    else process.env.BACKEND_URL = originalBackendUrl
  })

  test("provider catalog keeps live mode disabled until marketplace payouts are ready", () => {
    expect(PAYMENT_PROVIDER_SPECS.iyzico.adapterAvailable).toBe(true)
    expect(PAYMENT_PROVIDER_SPECS.paytr.adapterAvailable).toBe(true)
    expect(PAYMENT_PROVIDER_SPECS.iyzico.liveAvailable).toBe(false)
    expect(PAYMENT_PROVIDER_SPECS.paytr.liveAvailable).toBe(false)
    expect(PAYMENT_PROVIDER_SPECS["stripe-connect"].adapterAvailable).toBe(false)
    expect(providerBaseUrl("iyzico", "test")).toBe("https://sandbox-api.iyzipay.com")
    expect(providerBaseUrl("iyzico", "live")).toBe("https://api.iyzipay.com")
  })

  test("iyzico connection test uses IYZWSv2 HMAC signature and a non-existent token", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({
      status: "failure",
      errorCode: "1000",
      errorMessage: "token not found",
    }, 400))

    const result = await testPaymentProvider("iyzico", "test", {
      apiKey: "sandbox-api-key",
      secretKey: "sandbox-secret-key",
    }, "")

    expect(result.status).toBe("sandbox_ready")
    expect(result.message).toContain("ödeme veya tahsilat başlatılmadı")

    const [url, request] = (global.fetch as jest.Mock).mock.calls[0]
    expect(url).toBe("https://sandbox-api.iyzipay.com/payment/iyzipos/checkoutform/auth/ecom/detail")
    const randomKey = request.headers["x-iyzi-rnd"]
    const body = request.body
    const signature = createHmac("sha256", "sandbox-secret-key")
      .update(randomKey + "/payment/iyzipos/checkoutform/auth/ecom/detail" + body, "utf8")
      .digest("hex")
    const authPayload = Buffer.from(request.headers.authorization.replace("IYZWSv2 ", ""), "base64").toString("utf8")
    expect(authPayload).toBe(`apiKey:sandbox-api-key&randomKey:${randomKey}&signature:${signature}`)
    expect(JSON.parse(body).token).toBe("popitry-invalid-connection-test-token")
  })

  test("iyzico connection test rejects unauthorized credentials", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({ message: "unauthorized" }, 401))
    await expect(testPaymentProvider("iyzico", "test", {
      apiKey: "wrong-api-key",
      secretKey: "wrong-secret-key",
    }, "")).rejects.toThrow("iyzico kimlik bilgileri doğrulanamadı")
  })

  test("PayTR connection test validates signed test token and discards it", async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(jsonResponse({ status: "success", token: "discarded-iframe-token" }))
    const credentials = {
      merchantId: "123456",
      merchantKey: "merchant-key-test",
      merchantSalt: "merchant-salt-test",
    }
    const result = await testPaymentProvider("paytr", "test", credentials, "8.8.8.8")
    expect(result.status).toBe("sandbox_ready")
    expect(result.message).toContain("tahsilat yapılmadı")

    const [url, request] = (global.fetch as jest.Mock).mock.calls[0]
    expect(url).toBe("https://www.paytr.com/odeme/api/get-token")
    const form = new URLSearchParams(request.body.toString())
    expect(form.get("test_mode")).toBe("1")
    expect(form.get("merchant_id")).toBe("123456")
    expect(form.get("user_ip")).toBe("8.8.8.8")
    expect(form.get("paytr_token")).not.toContain("merchant-key-test")
    expect(form.get("paytr_token")).toBeTruthy()
    expect(result.message).not.toContain("discarded-iframe-token")
  })

  test("PayTR connection test rejects private IPs", async () => {
    await expect(testPaymentProvider("paytr", "test", {
      merchantId: "123456",
      merchantKey: "merchant-key-test",
      merchantSalt: "merchant-salt-test",
    }, "192.168.1.10")).rejects.toThrow("geçerli genel IP")
    expect(global.fetch).not.toHaveBeenCalled()
  })

  test("Stripe Connect cannot be tested or activated through this dynamic settings path yet", async () => {
    await expect(testPaymentProvider("stripe-connect", "test", {
      secretKey: "sk_test_example",
    }, "8.8.8.8")).rejects.toThrow("veritabanından çalışan ödeme adaptörü")
  })
})
