import { I18nProvider as Provider } from "@medusajs/ui"
import { PropsWithChildren, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { languages } from "../../i18n/languages"

type I18nProviderProps = PropsWithChildren

const formatLocaleCode = (code: string) => {
  return code.replace(/([a-z])([A-Z])/g, "$1-$2")
}

export const I18nProvider = ({ children }: I18nProviderProps) => {
  const { i18n } = useTranslation()

  const currentLanguage =
    languages.find((language) => language.code === i18n.resolvedLanguage) ||
    languages.find((language) => language.code === i18n.language) ||
    languages.find((language) => language.code === "tr")!

  const locale = currentLanguage.code
  const direction = currentLanguage.ltr ? "ltr" : "rtl"

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.setAttribute("dir", direction)
  }, [direction, locale])

  return <Provider locale={formatLocaleCode(locale)}>{children}</Provider>
}
