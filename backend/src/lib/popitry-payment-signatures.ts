import { createHmac, timingSafeEqual } from "node:crypto"

export function signIyzicoRequest(apiKey: string, secretKey: string, randomKey: string, uriPath: string, exactBody: string) {
  const signature = createHmac("sha256", secretKey).update(randomKey + uriPath + exactBody).digest("hex")
  const authorizationPayload = "apiKey:" + apiKey + "&randomKey:" + randomKey + "&signature:" + signature
  return {
    authorization: "IYZWSv2 " + Buffer.from(authorizationPayload, "utf8").toString("base64"),
    randomKey,
  }
}

function normalizedAmount(value: unknown): string {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ""
  return amount.toFixed(2).replace(/\.?0+$/, "")
}

export function verifyIyzicoResponseSignature(payload: Record<string, unknown>, secretKey: string): boolean {
  const signaturePayload = [
    String(payload.paymentStatus || ""),
    String(payload.paymentId || ""),
    String(payload.currency || ""),
    String(payload.basketId || ""),
    String(payload.conversationId || ""),
    normalizedAmount(payload.paidPrice),
    normalizedAmount(payload.price),
    String(payload.token || ""),
  ].join(":")
  const expected = createHmac("sha256", secretKey).update(signaturePayload).digest("hex")
  const received = String(payload.signature || "")
  const expectedBytes = Buffer.from(expected)
  const receivedBytes = Buffer.from(received)
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes)
}

export function verifyIyzicoCheckoutResponse(payload: Record<string, unknown>, secretKey: string, expectedConversationId: string, expectedAmountMinor: number): boolean {
  return payload.status === "success" &&
    payload.paymentStatus === "SUCCESS" &&
    Number(payload.fraudStatus) === 1 &&
    String(payload.conversationId || "") === expectedConversationId &&
    String(payload.currency || "").toUpperCase() === "TRY" &&
    Number.isFinite(Number(payload.paidPrice)) &&
    Number(payload.paidPrice) >= expectedAmountMinor / 100 &&
    verifyIyzicoResponseSignature(payload, secretKey)
}

export function createPaytrToken(input: {
  merchantId: string
  userIp: string
  merchantOid: string
  email: string
  paymentAmount: string
  userBasket: string
  noInstallment: string
  maxInstallment: string
  currency: string
  testMode: string
  merchantKey: string
  merchantSalt: string
}) {
  const hashText = input.merchantId + input.userIp + input.merchantOid + input.email +
    input.paymentAmount + input.userBasket + input.noInstallment + input.maxInstallment +
    input.currency + input.testMode
  return createHmac("sha256", input.merchantKey).update(hashText + input.merchantSalt).digest("base64")
}

export function verifyPaytrCallback(input: {
  merchantOid: string
  merchantSalt: string
  status: string
  totalAmount: string
  merchantKey: string
  receivedHash: string
}) {
  const expected = createHmac("sha256", input.merchantKey)
    .update(input.merchantOid + input.merchantSalt + input.status + input.totalAmount)
    .digest("base64")
  const expectedBytes = Buffer.from(expected)
  const receivedBytes = Buffer.from(input.receivedHash)
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes)
}

export function verifyStripeWebhookSignature(rawBody: Uint8Array, header: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const parts = header.split(",").map((part) => part.trim())
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2)
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3))
  if (!timestamp || !signatures.length) return false
  const timestampNumber = Number(timestamp)
  if (!Number.isFinite(timestampNumber) || Math.abs(nowSeconds - timestampNumber) > 300) return false
  const expected = createHmac("sha256", secret)
    .update(timestamp + "." + Buffer.from(rawBody).toString("utf8"))
    .digest("hex")
  const expectedBytes = Buffer.from(expected)
  return signatures.some((signature) => {
    const receivedBytes = Buffer.from(signature)
    return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes)
  })
}
