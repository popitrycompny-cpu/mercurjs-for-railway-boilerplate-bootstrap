import { resolveRuntimeSecurityConfig } from "../runtime-security"

describe("resolveRuntimeSecurityConfig", () => {
  it("keeps simple defaults for local development only", () => {
    expect(resolveRuntimeSecurityConfig({ NODE_ENV: "development" })).toEqual({
      jwtSecret: "supersecret",
      cookieSecret: "supersecret",
    })
  })

  it("rejects missing secrets on Render even when NODE_ENV is not production", () => {
    expect(() =>
      resolveRuntimeSecurityConfig({
        NODE_ENV: "development",
        RENDER_SERVICE_ID: "srv-popitry",
      }),
    ).toThrow("JWT_SECRET must be configured")
  })

  it("rejects short and known demo secrets in production", () => {
    expect(() =>
      resolveRuntimeSecurityConfig({
        NODE_ENV: "production",
        JWT_SECRET: "supersecret",
        COOKIE_SECRET: "a-short-secret",
      }),
    ).toThrow("JWT_SECRET must be configured")
  })

  it("accepts independent strong secrets in production", () => {
    expect(
      resolveRuntimeSecurityConfig({
        NODE_ENV: "production",
        JWT_SECRET: "a".repeat(48),
        COOKIE_SECRET: "b".repeat(48),
      }),
    ).toEqual({
      jwtSecret: "a".repeat(48),
      cookieSecret: "b".repeat(48),
    })
  })
})
