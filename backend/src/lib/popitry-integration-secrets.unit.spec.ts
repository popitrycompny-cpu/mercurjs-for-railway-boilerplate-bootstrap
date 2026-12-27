import { afterEach, describe, expect, it } from "@jest/globals"
import {
  decryptIntegrationCredentials,
  encryptIntegrationCredentials,
  hasIntegrationEncryptionKey,
} from "./popitry-integration-secrets"

const previousKey = process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY

afterEach(() => {
  if (previousKey === undefined) delete process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY
  else process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY = previousKey
})

describe("Popitry integration credential encryption", () => {
  it("encrypts and decrypts credential pairs without exposing plaintext", () => {
    process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64")
    const credentials = { apiKey: "test-api-key", secretKey: "test-secret-key" }
    const encrypted = encryptIntegrationCredentials(credentials)

    expect(encrypted.ciphertext).not.toContain(credentials.apiKey)
    expect(encrypted.ciphertext).not.toContain(credentials.secretKey)
    expect(decryptIntegrationCredentials(encrypted.ciphertext, encrypted.iv)).toEqual(credentials)
  })

  it("uses a fresh IV for every encryption", () => {
    process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString("base64")
    const first = encryptIntegrationCredentials({ apiKey: "same" })
    const second = encryptIntegrationCredentials({ apiKey: "same" })
    expect(first.iv).not.toBe(second.iv)
    expect(first.ciphertext).not.toBe(second.ciphertext)
  })

  it("fails closed when the encryption key is absent or malformed", () => {
    delete process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY
    expect(hasIntegrationEncryptionKey()).toBe(false)
    expect(() => encryptIntegrationCredentials({ apiKey: "x" })).toThrow()
    process.env.POPITRY_INTEGRATION_ENCRYPTION_KEY = "not-a-key"
    expect(hasIntegrationEncryptionKey()).toBe(false)
  })
})
