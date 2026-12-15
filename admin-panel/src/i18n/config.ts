import type { InitOptions } from "i18next"

import translations from "./translations"

// Popitry panels start in Turkish. A language picked in the profile menu is
// stored under "lng" and takes priority on the next visit.
const getInitialLanguage = () => {
  if (typeof window === "undefined") {
    return "tr"
  }

  return window.localStorage.getItem("lng") || "tr"
}

export const defaultI18nOptions: InitOptions = {
  debug: process.env.NODE_ENV === "development",
  lng: getInitialLanguage(),
  detection: {
    caches: ["cookie", "localStorage", "header"],
    lookupCookie: "lng",
    lookupLocalStorage: "lng",
    order: ["cookie", "localStorage", "header"],
  },
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
  resources: translations,
  supportedLngs: Object.keys(translations),
}
