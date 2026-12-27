import { defineMiddlewares } from "@medusajs/framework/http"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      method: "POST",
      middlewares: [
        (req, _res, next) => {
          const body = (req.body || {}) as Record<string, any>
          const data = body.data && typeof body.data === "object" && !Array.isArray(body.data)
            ? body.data
            : {}
          // Never trust a browser-supplied IP. Express derives req.ip from the
          // configured trusted proxy chain; providers validate it before use.
          req.body = {
            ...body,
            data: {
              ...data,
              customer_ip: String(req.ip || ""),
            },
          }
          next()
        },
      ],
    },
  ],
})
