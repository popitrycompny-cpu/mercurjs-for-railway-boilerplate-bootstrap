import { createHmac, timingSafeEqual } from "node:crypto"
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../../lib/popitry-db"
import { decryptIntegrationCredentials } from "../../../../../lib/popitry-integration-secrets"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body || {}) as Record<string, unknown>
  const merchantOid = String(body.merchant_oid || "").trim()
  const status = String(body.status || "").trim().toLowerCase()
  const totalAmount = String(body.total_amount || "").trim()
  const receivedHash = String(body.hash || "").trim()
  if (!merchantOid || !status || !totalAmount || !receivedHash) {
    return res.status(400).send("Missing callback fields.")
  }

  const db = getPopitryDb()
  try {
    const testResult = await db.query(
      `select provider_reference, mode, amount_minor, status
         from public.popitry_payment_provider_tests
        where provider = 'paytr' and provider_reference = $1
        limit 1`,
      [merchantOid],
    )
    const test = testResult.rows[0]
    if (!test) return res.status(404).send("Test order not found.")
    if (test.status === "test_payment_verified") return res.status(200).send("OK")
    if (test.status !== "pending") return res.status(409).send("Test order is not pending.")

    const configResult = await db.query(
      `select mode, credentials_ciphertext, credentials_iv
         from public.popitry_payment_provider_configs
        where provider = 'paytr' limit 1`,
    )
    const config = configResult.rows[0]
    if (!config || config.mode !== test.mode) return res.status(409).send("Payment provider mode changed.")
    const credentials = decryptIntegrationCredentials(String(config.credentials_ciphertext), String(config.credentials_iv))
    const expectedHash = createHmac("sha256", credentials.merchantKey)
      .update(merchantOid + credentials.merchantSalt + status + totalAmount)
      .digest("base64")
    const expected = Buffer.from(expectedHash)
    const received = Buffer.from(receivedHash)
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      return res.status(401).send("Invalid PayTR callback signature.")
    }

    const successful = status === "success" && Number(totalAmount) >= Number(test.amount_minor)
    if (!successful) {
      await db.query(
        `update public.popitry_payment_provider_tests
            set status = 'failed', failure_code = $2, failure_message = 'PayTR test payment failed.', updated_at = now(), completed_at = now()
          where provider = 'paytr' and provider_reference = $1 and status = 'pending'`,
        [merchantOid, String(body.failed_reason_code || "PAYMENT_FAILED").slice(0, 100)],
      )
      await db.query(
        `update public.popitry_payment_provider_configs
            set last_test_status = 'failed', last_test_message = 'PayTR test ödeme doğrulaması başarısız.', last_tested_at = now(), updated_at = now(), version = version + 1
          where provider = 'paytr'`,
      )
      return res.status(200).send("OK")
    }

    await db.query(
      `update public.popitry_payment_provider_tests
          set status = 'test_payment_verified', updated_at = now(), completed_at = now()
        where provider = 'paytr' and provider_reference = $1 and status = 'pending'`,
      [merchantOid],
    )
    await db.query(
      `update public.popitry_payment_provider_configs
          set last_test_status = 'test_payment_verified', last_test_message = 'PayTR 1,00 TL test ödemesi ve imzalı callback doğrulandı.', last_tested_at = now(), updated_at = now(), version = version + 1
        where provider = 'paytr'`,
    )
    return res.status(200).send("OK")
  } catch (error) {
    console.error("PayTR test callback failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).send("Callback processing failed.")
  }
}
