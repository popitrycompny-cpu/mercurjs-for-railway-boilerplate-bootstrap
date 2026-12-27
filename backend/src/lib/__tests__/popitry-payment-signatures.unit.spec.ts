import { describe, expect, it } from "@jest/globals"
import { createHmac } from "node:crypto"
import {
  createPaytrToken,
  signIyzicoRequest,
  verifyIyzicoCheckoutResponse,
  verifyPaytrCallback,
  verifyStripeWebhookSignature,
} from "../popitry-payment-signatures"
import { parsePopitryWebhookBody } from "../popitry-webhook-body"

describe("Popitry payment-provider signatures", () => {
  it("builds the exact iyzico IYZWSv2 authorization payload and nonce header", () => {
    const signed = signIyzicoRequest("sandbox-api", "sandbox-secret", "nonce-123", "/payment/test", '{"amount":1}')
    const decoded = Buffer.from(signed.authorization.replace("IYZWSv2 ", ""), "base64").toString("utf8")
    const digest = createHmac("sha256", "sandbox-secret").update('nonce-123/payment/test{"amount":1}').digest("hex")
    expect(signed.randomKey).toBe("nonce-123")
    expect(decoded).toBe("apiKey:sandbox-api&randomKey:nonce-123&signature:" + digest)
  })

  it("rejects tampered iyzico response values and signatures", () => {
    const payload: Record<string, unknown> = {
      status: "success",
      paymentStatus: "SUCCESS",
      fraudStatus: 1,
      paymentId: "payment-1",
      currency: "TRY",
      basketId: "basket-1",
      conversationId: "test-1",
      paidPrice: "1.00",
      price: "1.00",
      token: "token-1",
    }
    const signedFields = ["SUCCESS", "payment-1", "TRY", "basket-1", "test-1", "1", "1", "token-1"].join(":")
    payload.signature = createHmac("sha256", "sandbox-secret").update(signedFields).digest("hex")
    expect(verifyIyzicoCheckoutResponse(payload, "sandbox-secret", "test-1", 100)).toBe(true)
    expect(verifyIyzicoCheckoutResponse({ ...payload, paidPrice: "0.50" }, "sandbox-secret", "test-1", 100)).toBe(false)
    expect(verifyIyzicoCheckoutResponse({ ...payload, conversationId: "other" }, "sandbox-secret", "test-1", 100)).toBe(false)
    expect(verifyIyzicoCheckoutResponse({ ...payload, signature: "00" }, "sandbox-secret", "test-1", 100)).toBe(false)
  })

  it("creates the PayTR token from the documented concatenated fields", () => {
    const input = {
      merchantId: "10001",
      userIp: "203.0.113.10",
      merchantOid: "POPITRYTEST1",
      email: "test@example.com",
      paymentAmount: "100",
      userBasket: "W1siVGVzdCIsIjEuMDAiLDFdXQ==",
      noInstallment: "0",
      maxInstallment: "0",
      currency: "TL",
      testMode: "1",
      merchantKey: "merchant-key",
      merchantSalt: "merchant-salt",
    }
    const expectedText = input.merchantId + input.userIp + input.merchantOid + input.email +
      input.paymentAmount + input.userBasket + input.noInstallment + input.maxInstallment +
      input.currency + input.testMode + input.merchantSalt
    const expected = createHmac("sha256", input.merchantKey).update(expectedText).digest("base64")
    expect(createPaytrToken(input)).toBe(expected)
  })

  it("verifies PayTR callbacks and rejects amount/status tampering", () => {
    const input = {
      merchantOid: "POPITRYTEST1",
      merchantSalt: "merchant-salt",
      status: "success",
      totalAmount: "100",
      merchantKey: "merchant-key",
    }
    const receivedHash = createHmac("sha256", input.merchantKey)
      .update(input.merchantOid + input.merchantSalt + input.status + input.totalAmount)
      .digest("base64")
    expect(verifyPaytrCallback({ ...input, receivedHash })).toBe(true)
    expect(verifyPaytrCallback({ ...input, totalAmount: "200", receivedHash })).toBe(false)
  })
  it("validates Stripe webhook signatures with timestamp tolerance and constant-time digest comparison", () => {
    const raw = Buffer.from('{"type":"ping"}')
    const timestamp = "1000"
    const signature = createHmac("sha256", "whsec_test").update(timestamp + "." + raw.toString("utf8")).digest("hex")
    const header = "t=" + timestamp + ",v1=" + signature
    expect(verifyStripeWebhookSignature(raw, header, "whsec_test", 1000)).toBe(true)
    expect(verifyStripeWebhookSignature(raw, header, "whsec_wrong", 1000)).toBe(false)
    expect(verifyStripeWebhookSignature(Buffer.from('{"type":"tampered"}'), header, "whsec_test", 1000)).toBe(false)
    expect(verifyStripeWebhookSignature(raw, header, "whsec_test", 1401)).toBe(false)
  })

  it("parses JSON and PayTR form-encoded webhook bodies without trusting client object coercion", () => {
    const json = Buffer.from('{"type":"payment_intent.succeeded"}')
    expect(parsePopitryWebhookBody(json, json, { "content-type": "application/json" }).type).toBe("payment_intent.succeeded")
    const form = Buffer.from("merchant_oid=POP123&status=success&total_amount=100")
    const parsed = parsePopitryWebhookBody(form, form, { "content-type": "application/x-www-form-urlencoded" })
    expect(parsed.merchant_oid).toBe("POP123")
    expect(parsed.total_amount).toBe("100")
  })

})
