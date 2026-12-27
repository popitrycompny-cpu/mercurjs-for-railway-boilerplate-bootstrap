import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../../lib/popitry-db"
import { decryptIntegrationCredentials } from "../../../../../lib/popitry-integration-secrets"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const ref = String(req.query.ref || "").trim()
  const body = (req.body || {}) as Record<string, unknown>
  const token = String(body.token || "").trim()
  if (!ref || !token || ref.length > 80 || token.length > 256) {
    return res.status(400).send("Invalid payment test callback.")
  }

  const db = getPopitryDb()
  try {
    const testResult = await db.query(
      `select provider_reference, mode, amount_minor, currency, provider_token, status
         from public.popitry_payment_provider_tests
        where provider = 'iyzico' and provider_reference = $1
        limit 1`,
      [ref],
    )
    const test = testResult.rows[0]
    if (!test) return res.status(404).send("Payment test not found.")
    if (test.status === "test_payment_verified") return res.status(200).send("OK")
    if (test.status !== "pending" || String(test.provider_token) !== token) {
      return res.status(409).send("Payment test token mismatch or expired.")
    }

    const configResult = await db.query(
      `select mode, credentials_ciphertext, credentials_iv
         from public.popitry_payment_provider_configs
        where provider = 'iyzico' limit 1`,
    )
    const config = configResult.rows[0]
    if (!config || config.mode !== test.mode) return res.status(409).send("Payment provider mode changed.")
    const credentials = decryptIntegrationCredentials(String(config.credentials_ciphertext), String(config.credentials_iv))

    const path = "/payment/iyzipos/checkoutform/auth/ecom/detail"
    const baseUrl = test.mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com"
    const requestBody = JSON.stringify({ locale: "tr", conversationId: ref, token })
    const randomKey = randomBytes(16).toString("hex")
    const signature = createHmac("sha256", credentials.secretKey)
      .update(randomKey + path + requestBody)
      .digest("hex")
    const authorization = "IYZWSv2 " + Buffer.from(
      "apiKey:" + credentials.apiKey + "&randomKey:" + randomKey + "&signature:" + signature,
    ).toString("base64")

    const response = await fetch(baseUrl + path, {
      method: "POST",
      headers: { authorization, "x-iyzi-rnd": randomKey, "content-type": "application/json" },
      body: requestBody,
      signal: AbortSignal.timeout(15_000),
    })
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>
    const paidPrice = Number(payload.paidPrice)
    const formatAmount = (value: unknown) => {
      const amount = Number(value)
      if (!Number.isFinite(amount)) return ""
      return amount.toFixed(2).replace(/\\.?0+$/, "")
    }
    const signaturePayload = [
      String(payload.paymentStatus || ""),
      String(payload.paymentId || ""),
      String(payload.currency || ""),
      String(payload.basketId || ""),
      String(payload.conversationId || ""),
      formatAmount(payload.paidPrice),
      formatAmount(payload.price),
      String(payload.token || ""),
    ].join(":")
    const expectedResponseSignature = createHmac("sha256", credentials.secretKey)
      .update(signaturePayload)
      .digest("hex")
    const receivedResponseSignature = String(payload.signature || "")
    const signatureMatches = expectedResponseSignature.length === receivedResponseSignature.length &&
      timingSafeEqual(Buffer.from(expectedResponseSignature), Buffer.from(receivedResponseSignature))
    const valid = response.ok &&
      payload.status === "success" &&
      payload.paymentStatus === "SUCCESS" &&
      Number(payload.fraudStatus) === 1 &&
      String(payload.conversationId || "") === ref &&
      String(payload.currency || "").toUpperCase() === "TRY" &&
      Number.isFinite(paidPrice) &&
      paidPrice >= Number(test.amount_minor) / 100 &&
      signatureMatches

    if (!valid) {
      await db.query(
        `update public.popitry_payment_provider_tests
            set status = 'failed', failure_code = $2, failure_message = $3, updated_at = now(), completed_at = now()
          where provider = 'iyzico' and provider_reference = $1 and status = 'pending'`,
        [ref, String(payload.errorCode || "PAYMENT_NOT_VERIFIED"), String(payload.errorMessage || payload.paymentStatus || "iyzico test payment not verified").slice(0, 400)],
      )
      await db.query(
        `update public.popitry_payment_provider_configs
            set last_test_status = 'failed', last_test_message = 'iyzico test ödeme doğrulaması başarısız.', last_tested_at = now(), updated_at = now(), version = version + 1
          where provider = 'iyzico'`,
      )
      return res.status(400).send("Payment verification failed.")
    }

    await db.query(
      `update public.popitry_payment_provider_tests
          set status = 'test_payment_verified', provider_payment_id = $2, updated_at = now(), completed_at = now()
        where provider = 'iyzico' and provider_reference = $1 and status = 'pending'`,
      [ref, String(payload.paymentId || payload.paymentConversationId || "") || null],
    )
    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = 'test_payment_verified', last_test_message = 'iyzico 1,00 TL test ödemesi ve ödeme durumu doğrulandı.', last_tested_at = now(), updated_at = now(), version = version + 1
        where provider = 'iyzico'`,
    )
    return res.status(200).send("OK")
  } catch (error) {
    console.error("iyzico test callback failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).send("Payment callback could not be processed.")
  }
}
