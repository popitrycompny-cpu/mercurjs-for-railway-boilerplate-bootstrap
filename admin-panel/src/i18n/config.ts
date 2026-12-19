import type { InitOptions } from "i18next"

import translations from "./translations"

// Keep the Popitry administration workspace in English on every device.
// The in-app language selector can still switch languages for the current session.
export const defaultI18nOptions: InitOptions = {
  debug: process.env.NODE_ENV === "development",
  lng: "en",
  detection: {
    caches: [],
    order: [],
  },
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
  resources: translations,
  supportedLngs: Object.keys(translations),
}
