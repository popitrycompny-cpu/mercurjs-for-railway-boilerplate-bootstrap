import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!req.auth_context?.actor_id) {
    return res.status(401).json({ message: "MercurJS yönetici oturumu gerekli." })
  }

  try {
    const result = await getPopitryDb().query(`
      select
        (select count(*)::int from public.products) as products_total,
        (select count(*)::int from public.products where status = 'active') as products_active,
        (select count(*)::int from public.categories) as categories_total,
        (select count(*)::int from public.categories where is_active = true) as categories_active,
        (select count(*)::int from public.orders) as orders_total,
        (select count(*)::int from public.orders where coalesce(lower(status), '') not in ('cancelled', 'canceled', 'refunded')) as open_orders,
        (select count(*)::int from public.users where role = 'customer' and is_active is not false and is_banned is not true) as customers,
        (select count(*)::int from public.stores) as stores_total,
        (select count(*)::int from public.stores where status = 'active') as stores_active,
        (select coalesce(sum(total), 0)::numeric from public.orders where coalesce(lower(payment_status), '') in ('paid', 'captured', 'succeeded', 'completed')) as paid_revenue,
        (select count(*)::int from public.payment_transactions) as payment_transactions,
        (select count(*)::int from public.payment_events where signature_valid = true) as verified_payment_events,
        (select count(*)::int from public.payment_refunds) as refunds_total
    `)
    const row = result.rows[0] || {}

    return res.status(200).json({
      data: {
        products: Number(row.products_total || 0),
        activeProducts: Number(row.products_active || 0),
        categories: Number(row.categories_total || 0),
        activeCategories: Number(row.categories_active || 0),
        orders: Number(row.orders_total || 0),
        openOrders: Number(row.open_orders || 0),
        customers: Number(row.customers || 0),
        stores: Number(row.stores_total || 0),
        activeStores: Number(row.stores_active || 0),
        paidRevenue: Number(row.paid_revenue || 0),
        paymentTransactions: Number(row.payment_transactions || 0),
        verifiedPaymentEvents: Number(row.verified_payment_events || 0),
        refunds: Number(row.refunds_total || 0),
      },
      source: "supabase-postgresql",
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Popitry Supabase overview failed:", error instanceof Error ? error.message : "unknown")
    return res.status(503).json({ message: "Popitry canlı ticaret verileri okunamadı." })
  }
}
