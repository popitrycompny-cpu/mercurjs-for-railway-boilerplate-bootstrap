import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getPopitryDb } from "../../../../lib/popitry-db"

const realProduct = `
  coalesce(legacy_payload->>'isDemo', 'false') <> 'true'
  and coalesce(legacy_payload->>'is_demo', 'false') <> 'true'
  and lower(coalesce(name, '')) not like 'popitry test %'
  and upper(coalesce(sku, '')) not like 'POPITRY-TEST-%'
`
const realOrder = `
  upper(coalesce(order_number, legacy_payload->>'orderNumber', legacy_payload->>'order_number', '')) not like '%DEMO%'
`
const realUser = `
  coalesce(legacy_payload->>'isDemo', 'false') <> 'true'
  and coalesce(legacy_payload->>'is_demo', 'false') <> 'true'
  and lower(coalesce(email, '')) not like '%@example.com'
  and lower(coalesce(email, '')) not like '%@test.%'
`
const realStore = `
  coalesce(legacy_payload->>'isDemo', 'false') <> 'true'
  and coalesce(legacy_payload->>'is_demo', 'false') <> 'true'
  and (coalesce(name, '') || ' ' || coalesce(slug, '')) !~* '(^|[[:space:]_-])(demo|test)([[:space:]_-]|$)'
`

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  if (!req.auth_context?.actor_id) {
    return res.status(401).json({ message: "MercurJS yönetici oturumu gerekli." })
  }

  try {
    const result = await getPopitryDb().query(`
      select
        (select count(*)::int from public.products where ${realProduct}) as products_total,
        (select count(*)::int from public.products where ${realProduct} and status = 'active') as products_active,
        (select count(*)::int from public.categories) as categories_total,
        (select count(*)::int from public.categories where is_active = true) as categories_active,
        (select count(*)::int from public.orders where ${realOrder}) as orders_total,
        (select count(*)::int from public.orders where ${realOrder} and coalesce(lower(status), '') not in ('cancelled', 'canceled', 'refunded')) as open_orders,
        (select count(*)::int from public.users where ${realUser} and role = 'customer') as customers_total,
        (select count(*)::int from public.users where ${realUser} and role = 'customer' and is_active is not false and is_banned is not true and coalesce(lower(status), '') = 'active') as customers_active,
        (select count(*)::int from public.stores where ${realStore}) as stores_total,
        (select count(*)::int from public.stores where ${realStore} and status = 'active') as stores_active,
        (select coalesce(sum(total), 0)::numeric from public.orders where ${realOrder} and coalesce(lower(payment_status), '') in ('paid', 'captured', 'succeeded', 'completed')) as paid_revenue,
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
        customers: Number(row.customers_total || 0),
        activeCustomers: Number(row.customers_active || 0),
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
