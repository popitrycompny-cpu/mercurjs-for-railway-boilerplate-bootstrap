import i18n from "i18next"
import { initReactI18next } from "react-i18next"

import { defaultI18nOptions } from "../../../i18n/config"

export const I18n = () => {
  if (i18n.isInitialized) {
    return null
  }

  // Keep the Popitry admin in Turkish by default. Do not let an old
  // browser language cookie/localStorage value silently switch it to English.
  i18n.use(initReactI18next).init({
    ...defaultI18nOptions,
    lng: "tr",
    fallbackLng: "tr",
    detection: undefined,
  })

  return null
}

export { i18n }
