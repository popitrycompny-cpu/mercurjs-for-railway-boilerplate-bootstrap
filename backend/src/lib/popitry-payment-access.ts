import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http"

type PaymentAdminAccess =
  | { actorId: string; email: string }
  | { status: number; message: string }

export async function requirePaymentAdmin(req: AuthenticatedMedusaRequest): Promise<PaymentAdminAccess> {
  const actorId = String(req.auth_context?.actor_id || "").trim()
  if (!actorId) return { status: 401, message: "Mercury Admin oturumu gerekli." }

  const allowed = (process.env.POPITRY_PAYMENT_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
  if (!allowed.length) {
    return {
      status: 503,
      message: "Ödeme ayarları için POPITRY_PAYMENT_ADMIN_EMAILS sahibi Mercury Admin e-posta izin listesi yapılandırılmalı.",
    }
  }

  try {
    const query = req.scope.resolve("query") as {
      graph: (input: Record<string, unknown>) => Promise<{ data?: Array<{ id?: string; email?: string }> }>
    }
    const result = await query.graph({
      entity: "user",
      fields: ["id", "email"],
      filters: { id: actorId },
      pagination: { take: 2 },
    })
    const users = result.data || []
    if (users.length !== 1 || !users[0]?.email) {
      return { status: 403, message: "Mercury Admin hesabının doğrulanmış e-posta bilgisi bulunamadı." }
    }
    const email = String(users[0].email).trim().toLowerCase()
    if (!allowed.includes(email)) {
      return { status: 403, message: "Bu Mercury Admin hesabının ödeme sağlayıcısı ayarlarını yönetme yetkisi yok." }
    }
    return { actorId, email }
  } catch {
    return { status: 503, message: "Mercury Admin yetkisi doğrulanamadı. Kullanıcı kaydını ve yönetici izinlerini kontrol et." }
  }
}
