import { defineMiddlewares } from "@medusajs/framework/http"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/hooks/popitry/payment-test/stripe",
      method: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
  ],
})
