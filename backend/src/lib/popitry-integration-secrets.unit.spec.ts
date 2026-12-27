/// <reference types="jest" />
import {
  decryptIntegrationCredentials,
  encryptIntegrationCredentials,
  hasIntegrationEncryptionKey,
  integrationVaultReady,
  loadIntegrationCredentials,
  storeIntegrationCredentials,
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


describe("Popitry Supabase Vault credentials", () => {
  const secretId = "00000000-0000-4000-8000-000000000000"

  it("stores new provider credentials as a Vault secret reference", async () => {
    const db = {
      query: jest.fn().mockResolvedValue({ rows: [{ secret_id: secretId }] }),
    }
    const credentials = { apiKey: "vault-test-key", secretKey: "vault-test-secret" }

    const stored = await storeIntegrationCredentials(db, "iyzico", "live", credentials)

    expect(stored).toEqual({ ciphertext: secretId, iv: "vault", keyVersion: 2 })
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("vault.create_secret"),
      [JSON.stringify(credentials), "popitry-payment-provider-iyzico-live", expect.any(String)],
    )
  })

  it("updates an existing Vault secret without creating a second secret", async () => {
    const db = { query: jest.fn().mockResolvedValue({ rows: [] }) }
    const credentials = { apiKey: "rotated-key", secretKey: "rotated-secret" }

    const stored = await storeIntegrationCredentials(db, "iyzico", "live", credentials, {
      credentials_ciphertext: secretId,
      credentials_iv: "vault",
      credentials_key_version: 2,
    })

    expect(stored.ciphertext).toBe(secretId)
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("vault.update_secret"),
      [secretId, JSON.stringify(credentials), "popitry-payment-provider-iyzico-live", expect.any(String)],
    )
  })

  it("loads provider credentials from Vault without returning a secret reference", async () => {
    const credentials = { apiKey: "private-key", secretKey: "private-secret" }
    const db = {
      query: jest.fn().mockResolvedValue({ rows: [{ decrypted_secret: JSON.stringify(credentials) }] }),
    }

    await expect(loadIntegrationCredentials(db, secretId, "vault", 2)).resolves.toEqual(credentials)
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("vault.decrypted_secrets"),
      [secretId],
    )
  })

  it("reports Vault availability through the database", async () => {
    const db = { query: jest.fn().mockResolvedValue({ rows: [{ ready: true }] }) }
    await expect(integrationVaultReady(db)).resolves.toBe(true)
  })
})
