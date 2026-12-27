import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { PaymentModuleOptions } from "@medusajs/framework/types"
import { Modules, PaymentWebhookEvents } from "@medusajs/framework/utils"

function getStorefrontUrl() {
  const value = process.env.STOREFRONT_URL || (process.env.STORE_CORS || "").split(",")[0].trim()
  return /^https:\/\/[a-z0-9.-]+$/i.test(value) ? value.replace(/\/+$/, "") : null
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const paymentModule = req.scope.resolve(Modules.PAYMENT) as { options?: PaymentModuleOptions }
    const options = paymentModule.options || {}
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)

    await eventBus.emit(
      {
        name: PaymentWebhookEvents.WebhookReceived,
        data: {
          provider: "iyzico_popitry",
          payload: {
            data: req.body,
            rawData: (req as any).rawBody,
            headers: req.headers,
          },
        },
      },
      {
        delay: options.webhook_delay || 5000,
        attempts: options.webhook_retries || 3,
      },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "iyzico callback could not be queued"
    console.error("[iyzico callback] webhook enqueue failed:", message)
    return res.status(400).send("Payment callback could not be processed.")
  }

  const storeUrl = getStorefrontUrl()
  if (storeUrl) {
    return res.redirect(303, storeUrl + "/checkout?payment=processing&provider=iyzico")
  }
  return res.status(200).send("Payment callback received. Return to the Popitry storefront to check your order.")
}
