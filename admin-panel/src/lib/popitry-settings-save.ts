type Values = Record<string, unknown>
type AdminRequest = (path: string, method?: "GET" | "PUT", body?: unknown) => Promise<unknown>
type PublicReader = () => Promise<unknown>
type Field = { name: string; expected: unknown; path: string[] }

export type SaveVerification = {
  adminReadback: boolean
  publicReadback: boolean
  mismatches: string[]
}

function object(value: unknown): Values {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Values : {}
}

function at(value: unknown, path: string[]): unknown {
  return path.reduce<unknown>((current, key) => object(current)[key], value)
}

// JSONB does not preserve object key order. Array order remains meaningful.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value !== null && typeof value === "object") {
    const record = object(value)
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, canonical(record[key])]))
  }
  return value
}

function mismatch(actual: unknown, fields: Field[]) {
  return fields.filter(({ expected, path }) => JSON.stringify(canonical(at(actual, path))) !== JSON.stringify(canonical(expected))).map(({ name }) => name)
}

async function verify(
  readAdmin: () => Promise<unknown>,
  readPublic: PublicReader,
  adminFields: Field[],
  publicFields: Field[],
): Promise<SaveVerification> {
  const [admin, storefront] = await Promise.allSettled([readAdmin(), readPublic()])
  const adminErrors = adminFields.length === 0 ? ["Yönetim doğrulama alanı yok"] : admin.status === "fulfilled" ? mismatch(admin.value, adminFields) : ["Yönetim API yeniden okuma"]
  const publicErrors = publicFields.length === 0 ? ["Müşteri doğrulama alanı yok"] : storefront.status === "fulfilled" ? mismatch(storefront.value, publicFields) : ["Müşteri API yeniden okuma"]
  return {
    adminReadback: adminErrors.length === 0,
    publicReadback: publicErrors.length === 0,
    mismatches: [...adminErrors, ...publicErrors],
  }
}

const SPLASH_FIELDS = ["enabled", "showOnWeb", "title", "badge", "subtitle", "image", "backgroundColor", "gradientColor", "accentColor", "durationSeconds"]
const HOME_HEADER_FIELDS = ["brandName", "searchPlaceholder", "showFavorites", "showNotifications", "showCart", "webWidgetOrder", "showHero", "useCmsHeroImageLink", "showFeaturedProducts", "showCategories", "showRecentProducts", "heroProductId", "heroSideProductId", "featuredProductIds", "homeCategoryIds", "webAnnouncementText", "webLogoUrl", "webFaviconUrl"]

// Persist through the real Adminium API, then independently read its saved
// settings and the Commerce public settings. The preview iframe is not a write path.
export async function saveSiteSettings(
  request: AdminRequest,
  readPublic: PublicReader,
  payload: Values,
): Promise<SaveVerification> {
  const splash = object(payload.splashScreen)
  if ("showOnWeb" in splash && typeof splash.showOnWeb !== "boolean") throw new Error("Web açılış ekranı seçeneği true/false olmalı.")
  const response = object(await request("/api/settings", "PUT", payload))
  if (response.success !== true) throw new Error(typeof response.message === "string" ? response.message : "Site ayarları kaydedilemedi.")
  return verifySiteSettings(request, readPublic, payload)
}

// A retry of readback must not issue another PUT or overwrite server changes.
export async function verifySiteSettings(
  request: AdminRequest,
  readPublic: PublicReader,
  payload: Values,
): Promise<SaveVerification> {
  const header = object(payload.homeHeader)
  const splash = object(payload.splashScreen)
  const commerce = object(payload.commerce)
  const cod = object(object(commerce.paymentMethods).cash_on_delivery)
  const fields: Field[] = [
    ...["siteName", "siteDescription", "logoUrl", "appIconUrl", "maintenanceTitle", "maintenanceMessage", "appKillSwitch"]
      .filter((key) => key in payload).map((key) => ({ name: key, expected: payload[key], path: [key] })),
    ...SPLASH_FIELDS.filter((key) => key in splash).map((key) => ({ name: "splashScreen." + key, expected: splash[key], path: ["splashScreen", key] })),
    ...["taxProfiles", "shippingZones"].filter(key => key in commerce).map(key => ({ name: "commerce." + key, expected: commerce[key], path: ["commerce", key] })),
    ...["enabled", "maxOrderTotal"].filter(key => key in cod).map(key => ({ name: "commerce.paymentMethods.cash_on_delivery." + key, expected: cod[key], path: ["commerce", "paymentMethods", "cash_on_delivery", key] })),
    ...HOME_HEADER_FIELDS.filter((key) => key in header).map((key) => ({ name: "homeHeader." + key, expected: header[key], path: ["homeHeader", key] })),
  ]
  const adminFields = [...fields, ...["maintenanceMode", "announcementText", "faviconUrl"]
    .filter((key) => key in payload).map((key) => ({ name: key, expected: payload[key], path: [key] }))]
  const publicFields = [...fields]
  if ("maintenanceMode" in payload || payload.appKillSwitch === true) publicFields.push({
    name: "maintenanceMode", expected: payload.maintenanceMode === true || payload.appKillSwitch === true, path: ["maintenanceMode"],
  })
  return verify(
    async () => {
      const value = object(await request("/api/settings"))
      if (value.success !== true || !value.settings || typeof value.settings !== "object" || Array.isArray(value.settings)) throw new Error("Yönetim ayarı okunamadı.")
      return value.settings
    },
    readPublic, adminFields, publicFields,
  )
}

export async function saveThemeSettings(
  request: AdminRequest,
  readPublic: PublicReader,
  payload: Values,
): Promise<SaveVerification> {
  const response = object(await request("/api/ui/theme", "PUT", payload))
  if (response.success === false) throw new Error(typeof response.message === "string" ? response.message : "Tema ayarları kaydedilemedi.")
  const adminFields = Object.keys(payload).map((key) => ({ name: key, expected: payload[key], path: [key] }))
  // Adminium writes radii to design, not raw theme.cardRadius/buttonRadius.
  const publicFields = Object.keys(payload).map((key) => ({
    name: key, expected: payload[key],
    path: key === "buttonRadius" ? ["design", "buttons", "radius"]
      : key === "cardRadius" ? ["design", "general", "borderRadius"]
      : ["theme", key === "darkMode" ? "darkModeEnabled" : key],
  }))
  return verify(() => request("/api/ui/theme"), readPublic, adminFields, publicFields)
}

export async function readPublicSiteSettings(url: string, request: typeof fetch = fetch): Promise<unknown> {
  const response = await request(url, { method: "GET", headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) })
  const payload = object(await response.json())
  if (!response.ok || payload.success !== true || !payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)) throw new Error("Müşteri ayar API'si okunamadı.")
  return payload.data
}

export function formatSaveVerification(result: SaveVerification, action: "save" | "read" = "save"): string {
  const evidence = "Yönetim kaydı: " + (result.adminReadback ? "doğrulandı" : "doğrulanamadı") + ". Müşteri API: " + (result.publicReadback ? "doğrulandı" : "doğrulanamadı") + "."
  if (result.adminReadback && result.publicReadback) {
    return (action === "save" ? "Ayarlar kaydedildi. " : "Yeni kayıt yapılmadı. ") + evidence + " Bu, verinin doğrulanmasıdır; ilgili arayüzde uygulanmasını tek başına kanıtlamaz."
  }
  return (action === "save" ? "Kaydetme isteği kabul edildi; " : "Yeni kayıt yapılmadı; ") + "kalıcı kayıt/yayın okuması tam doğrulanamadı. " + evidence + " Kontrol edilecek: " + [...new Set(result.mismatches)].join(", ") + ". Tekrar kaydetmeden önce ayarların durumunu doğrula."
}

type BannerFields = {
  title: string
  image_url: string
  target_url: string
  placement: string
}

// POST success alone is not evidence that the active public CMS includes the record.
// Require its newly assigned identifier; matching a pre-existing title is insufficient.
export async function verifyPublicBanner(created: unknown, submitted: BannerFields, readPublic: PublicReader): Promise<boolean> {
  const response = object(created)
  const candidates = [response, object(response.data), object(response.banner), object(object(response.data).banner)]
  const id = candidates.map(candidate => candidate.id ?? candidate._id).find(value => typeof value === "string" && value)
  if (!id) return false
  try {
    const value = await readPublic()
    if (!Array.isArray(value)) return false
    const row = value.map(object).find(record => (record.id ?? record._id) === id)
    return Boolean(row && row.title === submitted.title && row.imageUrl === submitted.image_url &&
      row.linkUrl === submitted.target_url && row.type === (submitted.placement === "home-hero" ? "main" : submitted.placement))
  } catch {
    return false
  }
}
