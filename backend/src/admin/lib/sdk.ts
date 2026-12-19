import Medusa from "@medusajs/js-sdk"

/**
 * Reuse the same Medusa session used by the existing Mercury admin dashboard.
 * The backend URL is injected by the current Render build configuration.
 */
export const sdk = new Medusa({
  baseUrl: import.meta.env.VITE_MEDUSA_BACKEND_URL || "/",
  auth: {
    type: "session",
  },
})
