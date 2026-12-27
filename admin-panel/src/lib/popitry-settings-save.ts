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

function mismatch(actual: unknown, fields: Field[]) {
  return fields.filter(({ expected, path }) => JSON.stringify(at(actual, path)) !== JSON.stringify(expected)).map(({ name }) => name)
}

async function verify(
  readAdmin: () => Promise<unknown>,
  readPublic: PublicReader,
  adminFields: Field[],
  publicFields: Field[],
): Promise<SaveVerification> {
  const [admin, storefront] = await Promise.allSettled([readAdmin(), readPublic()])
  const adminErrors = admin.status === "fulfilled" ? mismatch(admin.value, adminFields) : ["Yönetim API yeniden okuma"]
  const publicErrors = storefront.status === "fulfilled" ? mismatch(storefront.value, publicFields) : ["Müşteri API yeniden okuma"]
  return {
    adminReadback: adminErrors.length === 0,
    publicReadback: publicErrors.length === 0,
    mismatches: [...adminErrors, ...publicErrors],
  }
}

const HOME_HEADER_FIELDS = ["brandName", "searchPlaceholder", "showFavorites", "showNotifications", "showCart", "webWidgetOrder", "showHero", "showFeaturedProducts", "showCategories", "showRecentProducts", "heroProductId", "heroSideProductId", "featuredProductIds", "homeCategoryIds", "webAnnouncementText", "webLogoUrl", "webFaviconUrl"]

// Persist through the real Adminium API, then independently read its saved
// settings and the Commerce public settings. The preview iframe is not a write path.
export async function saveSiteSettings(
  request: AdminRequest,
  readPublic: PublicReader,
  payload: Values,
): Promise<SaveVerification> {
  const response = object(await request("/api/settings", "PUT", payload))
  if (response.success !== true) throw new Error(typeof response.message === "string" ? response.message : "Site ayarları kaydedilemedi.")

  const header = object(payload.homeHeader)
  const fields: Field[] = [
    ...["siteName", "siteDescription", "logoUrl", "appIconUrl", "maintenanceTitle", "maintenanceMessage", "appKillSwitch"]
      .filter((key) => key in payload).map((key) => ({ name: key, expected: payload[key], path: [key] })),
    ...HOME_HEADER_FIELDS.filter((key) => key in header).map((key) => ({ name: "homeHeader." + key, expected: header[key], path: ["homeHeader", key] })),
  ]
  const adminFields = [...fields, ...["maintenanceMode", "announcementText", "faviconUrl"]
    .filter((key) => key in payload).map((key) => ({ name: key, expected: payload[key], path: [key] }))]
  const publicFields = [...fields]
  if ("maintenanceMode" in payload) publicFields.push({
    name: "maintenanceMode", expected: payload.maintenanceMode === true || payload.appKillSwitch === true, path: ["maintenanceMode"],
  })
  return verify(
    async () => {
      const value = object(await request("/api/settings"))
      if (value.success !== true || !value.settings) throw new Error("Yönetim ayarı okunamadı.")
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
  await request("/api/ui/theme", "PUT", payload)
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
  if (!response.ok || payload.success !== true || !payload.data || typeof payload.data !== "object") throw new Error("Müşteri ayar API'si okunamadı.")
  return payload.data
}

export function formatSaveVerification(result: SaveVerification): string {
  if (result.adminReadback && result.publicReadback) {
    return "Ayarlar kaydedildi; yönetim ve müşteri API'lerinden yeniden okunarak doğrulandı. Açık müşteri sayfasını yenile."
  }
  return "Kaydetme isteği kabul edildi; kalıcı kayıt/yayın okuması tam doğrulanamadı: " + [...new Set(result.mismatches)].join(", ") + ". Tekrar kaydetmeden önce ayarları yenile."
}
