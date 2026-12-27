import { defineMiddlewares } from "@medusajs/framework/http"

const attachTrustedPaymentIp = (req: any, _res: any, next: () => void) => {
  const body = req.body && typeof req.body === "object" ? req.body : {}
  const data = body.data && typeof body.data === "object" ? body.data : {}
  body.data = { ...data, ip: String(req.ip || "") }
  req.body = body
  next()
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      method: ["POST"],
      middlewares: [attachTrustedPaymentIp],
    },
    {
      matcher: "/hooks/popitry/payment-test/stripe",
      method: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
  ],
})
