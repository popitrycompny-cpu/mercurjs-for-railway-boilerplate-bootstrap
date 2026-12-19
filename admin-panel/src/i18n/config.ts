import type { InitOptions } from "i18next"

import translations from "./translations"

// Popitry admin always opens in Turkish. The language selector can still
// change the active language after the dashboard has loaded.
const getInitialLanguage = () => "tr"

export const defaultI18nOptions: InitOptions = {
  debug: process.env.NODE_ENV === "development",
  lng: getInitialLanguage(),
  detection: {
    caches: ["cookie", "localStorage"],
    lookupCookie: "lng",
    lookupLocalStorage: "lng",
    order: ["localStorage", "cookie"],
  },
  fallbackLng: "tr",
  interpolation: {
    escapeValue: false,
  },
  resources: translations,
  supportedLngs: Object.keys(translations),
}
