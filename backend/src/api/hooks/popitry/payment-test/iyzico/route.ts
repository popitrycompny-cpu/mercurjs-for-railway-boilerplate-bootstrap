import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../../lib/popitry-db"
import { decryptIntegrationCredentials } from "../../../../../lib/popitry-integration-secrets"
import { signIyzicoRequest, verifyIyzicoCheckoutResponse } from "../../../../../lib/popitry-payment-signatures"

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
      `select provider_reference, mode, amount_minor, currency, provider_token_hash, status
         from public.popitry_payment_provider_tests
        where provider = 'iyzico' and provider_reference = $1
        limit 1`,
      [ref],
    )
    const test = testResult.rows[0]
    if (!test) return res.status(404).send("Payment test not found.")
    if (test.status === "test_payment_verified") return res.status(200).send("OK")
    const receivedTokenHash = createHash("sha256").update(token).digest("hex")
    const expectedTokenHash = String(test.provider_token_hash || "")
    const tokenMatches = expectedTokenHash.length === receivedTokenHash.length && timingSafeEqual(Buffer.from(expectedTokenHash), Buffer.from(receivedTokenHash))
    if (test.status !== "pending" || !tokenMatches) {
      return res.status(409).send("Payment test token mismatch or expired.")
    }

    const configResult = await db.query(
      `select mode, credentials_ciphertext, credentials_iv
         from public.popitry_payment_provider_configs
        where provider = 'iyzico' and mode = $1 limit 1`,
      [test.mode],
    )
    const config = configResult.rows[0]
    if (!config || config.mode !== test.mode) return res.status(409).send("Payment provider mode changed.")
    const credentials = decryptIntegrationCredentials(String(config.credentials_ciphertext), String(config.credentials_iv))

    const path = "/payment/iyzipos/checkoutform/auth/ecom/detail"
    const baseUrl = test.mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com"
    const requestBody = JSON.stringify({ locale: "tr", conversationId: ref, token })
    const signed = signIyzicoRequest(credentials.apiKey, credentials.secretKey, randomBytes(16).toString("hex"), path, requestBody)

    const response = await fetch(baseUrl + path, {
      method: "POST",
      headers: { authorization: signed.authorization, "x-iyzi-rnd": signed.randomKey, "content-type": "application/json" },
      body: requestBody,
      signal: AbortSignal.timeout(15_000),
    })
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>
    const valid = response.ok && verifyIyzicoCheckoutResponse(payload, credentials.secretKey, ref, Number(test.amount_minor))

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
