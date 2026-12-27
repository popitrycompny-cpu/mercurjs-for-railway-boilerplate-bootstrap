import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const ALGORITHM = "aes-256-gcm"
const IV_BYTES = 12
const TAG_BYTES = 16

function encryptionKey(): Buffer {
  const encoded = process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY || ""
  const key = Buffer.from(encoded, "base64")
  if (key.length !== 32) {
    throw new Error("POPITRY_INTEGRATION_ENCRYPTION_KEY must be a base64-encoded 32-byte key.")
  }
  return key
}

export function encryptIntegrationCredentials(value: Record<string, string>) {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv)
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ])
  const sealed = Buffer.concat([ciphertext, cipher.getAuthTag()])
  return {
    ciphertext: sealed.toString("base64"),
    iv: iv.toString("base64"),
    keyVersion: 1,
  }
}

export function decryptIntegrationCredentials(ciphertext: string, ivText: string): Record<string, string> {
  const sealed = Buffer.from(ciphertext, "base64")
  const iv = Buffer.from(ivText, "base64")
  if (iv.length !== IV_BYTES || sealed.length <= TAG_BYTES) {
    throw new Error("Stored payment credentials are malformed.")
  }
  const body = sealed.subarray(0, sealed.length - TAG_BYTES)
  const tag = sealed.subarray(sealed.length - TAG_BYTES)
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), iv)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8")
  const parsed = JSON.parse(plaintext) as unknown
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Stored payment credentials have an invalid format.")
  }
  return Object.fromEntries(
    Object.entries(parsed).map(([key, value]) => [key, String(value ?? "")]),
  )
}

export function hasIntegrationEncryptionKey(): boolean {
  try {
    encryptionKey()
    return true
  } catch {
    return false
  }
}
