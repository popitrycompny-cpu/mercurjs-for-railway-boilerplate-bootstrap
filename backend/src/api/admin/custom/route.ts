import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Authenticated Popitry admin overview.
 *
 * Counts are read from the same PostgreSQL-backed Medusa modules used by the
 * admin dashboard. This endpoint intentionally performs no writes and never
 * returns customer, order, or product personal data.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const productService = req.scope.resolve("product")
  const orderService = req.scope.resolve("order")
  const customerService = req.scope.resolve("customer")

  const [products, orders, customers] = await Promise.all([
    productService.listAndCount({}, { take: 1 }),
    orderService.listAndCount({}, { take: 1 }),
    customerService.listAndCount({}, { take: 1 }),
  ])

  res.status(200).json({
    data: {
      products: { total: products[1] },
      orders: { total: orders[1] },
      customers: { total: customers[1] },
    },
    source: "mercurjs-postgresql",
    generated_at: new Date().toISOString(),
  })
}
