import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Authenticated Popitry admin overview.
 *
 * Query Graph reads aggregate metadata from the same PostgreSQL-backed
 * commerce entities used by the Medusa dashboard. No customer or order
 * personal data is returned and this endpoint never performs writes.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve("query")

  const [products, orders, customers] = await Promise.all([
    query.graph({
      entity: "product",
      fields: ["id"],
      pagination: { skip: 0, take: 1 },
    }),
    query.graph({
      entity: "order",
      fields: ["id"],
      pagination: { skip: 0, take: 1 },
    }),
    query.graph({
      entity: "customer",
      fields: ["id"],
      pagination: { skip: 0, take: 1 },
    }),
  ])

  res.status(200).json({
    data: {
      products: { total: products.metadata?.count ?? products.data.length },
      orders: { total: orders.metadata?.count ?? orders.data.length },
      customers: { total: customers.metadata?.count ?? customers.data.length },
    },
    source: "mercurjs-postgresql",
    generated_at: new Date().toISOString(),
  })
}
