import { resolveStorageConfig } from "../storage"

describe("resolveStorageConfig", () => {
  const s3Environment = {
    NODE_ENV: "production",
    S3_FILE_URL: "https://xakkmdhjsfajsgqbeqdt.supabase.co/storage/v1/object/public/product-media",
    S3_ACCESS_KEY_ID: "test-access-key-not-real",
    S3_SECRET_ACCESS_KEY: "test-secret-key-not-real",
    S3_REGION: "eu-central-1",
    S3_BUCKET: "product-media",
    S3_ENDPOINT: "https://xakkmdhjsfajsgqbeqdt.storage.supabase.co/storage/v1/s3",
    S3_FORCE_PATH_STYLE: "true",
    S3_ACL: "false",
  }

  it("uses the Supabase S3-compatible storage contract in production", () => {
    const config = resolveStorageConfig(s3Environment)
    expect(config.kind).toBe("s3")
    if (config.kind !== "s3") throw new Error("Expected S3 storage")
    expect(config.options.bucket).toBe("product-media")
    expect(config.options.acl).toBe(false)
    expect(config.options.additional_client_config?.forcePathStyle).toBe(true)
  })

  it("fails closed instead of using ephemeral local storage in production", () => {
    expect(() => resolveStorageConfig({ NODE_ENV: "production" })).toThrow(
      "Production storage is not configured",
    )
  })

  it("rejects partial S3 credentials", () => {
    expect(() => resolveStorageConfig({
      NODE_ENV: "production",
      S3_ENDPOINT: s3Environment.S3_ENDPOINT,
      S3_BUCKET: s3Environment.S3_BUCKET,
    })).toThrow("Incomplete S3 configuration")
  })

  it("rejects insecure HTTP URLs for S3-compatible object storage", () => {
    expect(() => resolveStorageConfig({
      ...s3Environment,
      S3_ENDPOINT: "http://storage.example.invalid/s3",
    })).toThrow("S3_ENDPOINT must use HTTPS")
    expect(() => resolveStorageConfig({
      ...s3Environment,
      S3_FILE_URL: "http://cdn.example.invalid/product-media",
    })).toThrow("S3_FILE_URL must use HTTPS")
  })

  it("rejects mixed S3 and legacy MinIO settings", () => {
    expect(() => resolveStorageConfig({
      ...s3Environment,
      MINIO_ENDPOINT: "https://minio.example.invalid",
    })).toThrow("Do not mix S3_* and legacy MINIO_*")
  })

  it("keeps local storage available only for development", () => {
    expect(resolveStorageConfig({ NODE_ENV: "development" })).toEqual({ kind: "local" })
  })
})
