import { requirePaymentAdmin } from "../popitry-payment-access"

describe("Mercury payment settings access control", () => {
  const originalAllowlist = process.env.POPITRY_PAYMENT_ADMIN_EMAILS

  afterEach(() => {
    if (originalAllowlist === undefined) delete process.env.POPITRY_PAYMENT_ADMIN_EMAILS
    else process.env.POPITRY_PAYMENT_ADMIN_EMAILS = originalAllowlist
  })

  function request(actorId: string, email?: string) {
    return {
      auth_context: actorId ? { actor_id: actorId } : undefined,
      scope: {
        resolve: jest.fn(() => ({
          graph: jest.fn().mockResolvedValue({
            data: email ? [{ id: actorId, email }] : [],
          }),
        })),
      },
    } as any
  }

  test("requires an authenticated Mercury Admin session", async () => {
    delete process.env.POPITRY_PAYMENT_ADMIN_EMAILS
    const result = await requirePaymentAdmin(request(""))
    expect(result).toEqual({ status: 401, message: "Mercury Admin oturumu gerekli." })
  })

  test("fails closed when the owner email allowlist is not configured", async () => {
    delete process.env.POPITRY_PAYMENT_ADMIN_EMAILS
    const result = await requirePaymentAdmin(request("admin_1", "owner@example.com"))
    expect("status" in result ? result.status : undefined).toBe(503)
  })

  test("rejects an authenticated admin who is not on the payment allowlist", async () => {
    process.env.POPITRY_PAYMENT_ADMIN_EMAILS = "owner@example.com, finance@example.com"
    const result = await requirePaymentAdmin(request("admin_2", "staff@example.com"))
    expect("status" in result ? result.status : undefined).toBe(403)
  })

  test("allows only the configured Mercury Admin owner email", async () => {
    process.env.POPITRY_PAYMENT_ADMIN_EMAILS = " OWNER@example.com, finance@example.com "
    const result = await requirePaymentAdmin(request("admin_1", "owner@example.com"))
    expect(result).toEqual({ actorId: "admin_1", email: "owner@example.com" })
  })
})
