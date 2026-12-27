import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!req.auth_context?.actor_id) {
    return res.status(401).json({ message: "Mercury yönetici oturumu gerekli." })
  }

  try {
    const query = req.scope.resolve("query")
    const entities = ["product", "order", "customer", "seller"] as const
    const counts: Record<string, number> = {}

    await Promise.all(entities.map(async (entity) => {
      try {
        const result = await query.graph({
          entity,
          fields: ["id"],
          pagination: { skip: 0, take: 1 },
        })
        counts[entity === "product" ? "products" : entity === "order" ? "orders" : entity === "customer" ? "customers" : "sellers"] =
          Number(result.metadata?.count ?? result.data.length)
      } catch (error) {
        if (entity !== "seller") throw error
        counts.sellers = 0
      }
    }))

    return res.status(200).json({
      data: {
        products: counts.products || 0,
        orders: counts.orders || 0,
        customers: counts.customers || 0,
        sellers: counts.sellers || 0,
      },
      source: "mercurjs-postgresql",
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Popitry Mercury overview failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({ message: "Mercury ticaret verileri okunamadı." })
  }
}
