import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import PaytrPaymentProviderService from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [PaytrPaymentProviderService],
})
