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


type SqlExecutor = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
}

const VAULT_IV_MARKER = "vault"
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function storeIntegrationCredentials(
  db: SqlExecutor,
  provider: string,
  mode: string,
  credentials: Record<string, string>,
  existing?: { credentials_ciphertext?: string | null; credentials_iv?: string | null; credentials_key_version?: number | null } | null,
) {
  const secretName = `popitry-payment-provider-${provider}-${mode}`
  const description = `Encrypted ${provider} ${mode} credentials for Popitry payment processing.`
  const secretValue = JSON.stringify(credentials)
  const existingId = String(existing?.credentials_ciphertext || "")
  let secretId: string

  if (
    Number(existing?.credentials_key_version) >= 2 &&
    existing?.credentials_iv === VAULT_IV_MARKER &&
    UUID_PATTERN.test(existingId)
  ) {
    await db.query(
      "select vault.update_secret($1::uuid, $2::text, $3::text, $4::text, null::uuid)",
      [existingId, secretValue, secretName, description],
    )
    secretId = existingId
  } else {
    const created = await db.query(
      "select vault.create_secret($1::text, $2::text, $3::text) as secret_id",
      [secretValue, secretName, description],
    )
    secretId = String(created.rows[0]?.secret_id || "")
    if (!UUID_PATTERN.test(secretId)) {
      throw new Error("Supabase Vault did not return a valid payment secret ID.")
    }
  }

  return {
    ciphertext: secretId,
    iv: VAULT_IV_MARKER,
    keyVersion: 2,
  }
}

export async function loadIntegrationCredentials(
  db: SqlExecutor,
  ciphertext: string,
  ivText: string,
  keyVersion: number,
): Promise<Record<string, string>> {
  if (keyVersion >= 2 && ivText === VAULT_IV_MARKER && UUID_PATTERN.test(ciphertext)) {
    const result = await db.query(
      "select decrypted_secret from vault.decrypted_secrets where id = $1::uuid limit 1",
      [ciphertext],
    )
    const plaintext = String(result.rows[0]?.decrypted_secret || "")
    if (!plaintext) throw new Error("Stored payment credentials are unavailable in Supabase Vault.")
    const parsed = JSON.parse(plaintext) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Stored payment credentials have an invalid format.")
    }
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [key, String(value ?? "")]),
    )
  }

  return decryptIntegrationCredentials(ciphertext, ivText)
}

export async function integrationVaultReady(db: SqlExecutor): Promise<boolean> {
  const result = await db.query("select to_regclass('vault.decrypted_secrets') is not null as ready")
  return result.rows[0]?.ready === true
}
