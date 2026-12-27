import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import { popitryPaymentProviderServices } from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: popitryPaymentProviderServices,
})
