import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Link, useLocation } from "react-router-dom"
import { POPITRY_WORKSPACES, POPITRY_TASKS, popitryTaskForHash, popitryWorkspaceForHash } from "../../lib/popitry-admin-workspaces"
import type { PopitryWorkspace } from "../../lib/popitry-admin-workspaces"
import { OperationDirectory } from "./operation-directory"
import { ReleaseStatusPanel } from "./release-status-panel"

import { backendUrl, sdk } from "../../lib/client"
import { describePopiReadiness, requirePopiSave, describePopiTest, requirePopiReply } from "../../lib/popi-ai-readiness"
import { MERCURY_LIVENESS_SCOPE, readMercuryHealth } from "../../lib/mercury-health"
import { visibleRecords, mayManageRecord } from "../../lib/production-records"
import { layoutPayload, moveWidget, readWidgetLayout } from "../../lib/popitry-web-widget-layout"
import { readPublicHeroCatalog } from "../../lib/popitry-hero-products"
import { appendMerchandiseId, MAX_FEATURED_PRODUCTS, MAX_HOME_CATEGORIES, readPublicHomeCategories } from "../../lib/popitry-home-merchandising"
import type { MerchandiseOption } from "../../lib/popitry-home-merchandising"
import { formatSaveVerification, readPublicSiteSettings, saveSiteSettings, saveThemeSettings, verifyPublicBanner, verifySiteSettings } from "../../lib/popitry-settings-save"
import { readSiteControlSnapshot, siteControlDirty, siteControlReconcile, planSiteControlSave, type SiteControlSnapshot, type SiteControlValues } from "../../lib/popitry-site-control-draft"
import { pageWindow, productReceipt, orderReceipt, storeReceipt, archiveReceipt, adminTaskStatus } from "../../lib/popitry-manage-contracts"
import { AUTOMATION_TRIGGER_LABELS, automationTriggerLabel, supportsAutomaticNotification, readAutomationFlows, readAutomationRuns, summarizeAutomationRegistry, describeManualAutomationResult, AUTOMATION_DELIVERY_EVIDENCE } from "../../lib/popitry-automation-contract"
import {
  clearPopitryAdminToken,
  getPopitryAdminToken,
  savePopitryAdminToken,
} from "../../lib/popitry-admin-session"

const ADMINIUM_FUNCTION_URL =
  "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api"
const ADMINIUM_PUBLISHABLE_KEY =
  "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"
const CUSTOMER_STORE_URL = "https://popitry-plus.popitrycompny.workers.dev/"
const SELLER_PORTAL_URL = "https://popitry-seller-web.pages.dev"
const CANVAS_URL = "https://popitry-canvas-studio.pages.dev/"
const PUBLIC_SETTINGS_URL = "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/settings/public"
const PUBLIC_PRODUCTS_URL = new URL("../products/public", PUBLIC_SETTINGS_URL).href
const PUBLIC_BANNERS_URL = new URL("../banners/active", PUBLIC_SETTINGS_URL).href
const PUBLIC_CATEGORIES_URL = new URL("../categories/home", PUBLIC_SETTINGS_URL).href

const ORIGINAL_WEB_WIDGETS = [
  ["mosaic-1", "Ürün mozaiği 1"], ["store", "Mağaza vitrini"], ["duo-1", "İkili ürün kartı 1"],
  ["orders", "Siparişlerim"], ["tall-1", "Büyük ürün 1"], ["coupons", "Kuponlar"],
  ["rail", "Kayan ürün kartları"], ["reels", "Sana Özel"], ["mosaic-2", "Ürün mozaiği 2"],
  ["cart", "Sepetim"], ["duo-2", "İkili ürün kartı 2"], ["deals", "Fiyatı düşenler"], ["tall-2", "Büyük ürün 2"],
] as const
const ORIGINAL_WEB_ORDER: string[] = ORIGINAL_WEB_WIDGETS.map(([id]) => id)

type SsoResponse = {
  token?: string
  requires2FA?: boolean
  tempToken?: string
  message?: string
  user?: { email?: string; name?: string; role?: string }
  expiresIn?: number
}

type DashboardResponse = {
  stats: {
    totalProducts: number
    totalOrders: number
    totalUsers: number
    totalCustomers: number
    totalStores: number
    totalRevenue: number
    pendingOrders: number
    lowStockProducts: number
  }
  recentOrders?: Array<{
    id: string
    order_number?: string
    status?: string
    payment_status?: string
    total?: number
    currency?: string
    created_at?: string
  }>
}

type SiteSettings = {
  homeHeader?: {
    brandName?: string
    searchPlaceholder?: string
    showFavorites?: boolean
    showNotifications?: boolean
    showCart?: boolean
    webWidgetOrder?: string[]
    showHero?: boolean
    useCmsHeroImageLink?: boolean
    showFeaturedProducts?: boolean
    showCategories?: boolean
    showRecentProducts?: boolean
    heroProductId?: string
    heroSideProductId?: string
    featuredProductIds?: string[]
    homeCategoryIds?: string[]
    webAnnouncementText?: string
    webLogoUrl?: string
    webFaviconUrl?: string
  }
  siteName?: string
  logoUrl?: string
  faviconUrl?: string
  appIconUrl?: string
  siteDescription?: string
  announcementText?: string
  maintenanceMode?: boolean
  maintenanceTitle?: string
  maintenanceMessage?: string
  appKillSwitch?: boolean
  commerce?: {
    taxProfiles?: Array<{
      countryCode: string
      type?: string
      rules: Array<{ rate: number; code?: string; name?: string; isDefault?: boolean; productType?: string; [key: string]: unknown }>
      [key: string]: unknown
    }>
    shippingZones?: Array<{
      countries: string[]
      methods: Array<{ code: string; name: string; price?: number; currency?: string; enabled?: boolean; freeShippingThreshold?: number; minDeliveryDays?: number; maxDeliveryDays?: number; [key: string]: unknown }>
      [key: string]: unknown
    }>
    paymentMethods?: {
      cash_on_delivery?: {
        enabled?: boolean
        maxOrderTotal?: number
      }
    }
  }
  splashScreen?: {
    enabled?: boolean
    showOnWeb?: boolean
    title?: string
    badge?: string
    subtitle?: string
    image?: string
    backgroundColor?: string
    gradientColor?: string
    accentColor?: string
    durationSeconds?: number
  }
}

type SiteSettingsResponse = {
  settings: SiteSettings
}

type SalesAnalytics = {
  rangeDays: number
  orderCount: number
  paidOrderCount: number
  cancelledOrderCount: number
  salesByCurrency: Record<string, number>
  newUserCount: number
  newSellerCount: number
  newCustomerCount: number
  productCount: number
  lowStockProductCount: number
  storeCount: number
}

type SalesAnalyticsResponse = {
  success?: boolean
  analytics: SalesAnalytics
}

type UiThemeSettings = {
  primaryColor: string
  secondaryColor: string
  accentColor: string
  fontFamily: string
  buttonRadius: number
  cardRadius: number
  darkMode: boolean
}

type SecurityStatsResponse = {
  data: {
    totalAuditLogs: number
    blockedIpCount: number
    activeSessions: number
    securityEvents: number
  }
}

type FinanceSummaryResponse = {
  success?: boolean
  summary: {
    orderRevenueByCurrency: Record<string, number>
    financeGrossByCurrency: Record<string, number>
    commissionsByCurrency: Record<string, number>
    sellerNetByCurrency: Record<string, number>
    pendingPayoutByCurrency: Record<string, number>
    paidPayoutByCurrency: Record<string, number>
    paidOrderCount: number
    financeRecordCount: number
    ledgerEntryCount: number
    payoutRequestCount: number
    pendingPayoutCount: number
  }
}

type IntegrationInfo = {
  integration_key: string
  name: string
  category: string
  provider: string
  base_url: string
  model: string
  enabled: boolean
  has_secret: boolean
  last_test_status?: string | null
  last_tested_at?: string | null
  updated_at?: string | null
  auth_type?: string
  config?: { healthPath?: string }
}

type IntegrationsResponse = {
  success: boolean
  integrations: IntegrationInfo[]
}

type StaffMember = {
  id: string
  name: string
  email: string
  role: string
  status: string
  is_active: boolean
  is_banned: boolean
}

type StaffResponse = {
  success: boolean
  data: StaffMember[]
  pagination: { total: number; page: number; limit: number; totalPages: number }
  roleCounts: Record<string, number>
}

type AutomationInfo = {
  id: string
  name: string
  trigger: string
  action: string
  isActive: boolean
  executionCount: number
  last_executed_at?: string | null
}

type AutomationRun = {
  id: string
  status: string
  trigger: string
  started_at: string
  finished_at?: string | null
  error?: string | null
  output?: Record<string, unknown>
}

type AutomationsResponse = {
  success: boolean
  data: AutomationInfo[]
}

type PopiChatMessage = {
  role: "user" | "assistant"
  content: string
}

type EntityListResponse<T> = {
  data: T[]
  total: number
  page: number
  limit: number
  pagination?: { total: number; totalPages: number; page: number; limit: number }
}

type LiveProduct = {
  _id: string
  id?: string
  name: string
  sku?: string
  slug?: string
  description?: string
  price: number
  salePrice?: number | null
  sale_price?: number | null
  stock?: number
  stock_available?: number
  status?: string
  image?: string
  imageUrl?: string
  store_id?: string
  category_id?: string | null
  category?: string
  isDemo?: boolean
}

type LiveOrder = {
  _id: string
  id?: string
  orderNumber?: string
  order_number?: string
  userName?: string
  userEmail?: string
  totalAmount?: number
  total?: number
  currency?: string
  status: string
  paymentStatus?: string
  payment_status?: string
  paymentMethod?: string
  createdAt?: string
  created_at?: string
  carrier?: string
  trackingNumber?: string
  isDemo?: boolean
}

type LiveCategory = {
  _id: string
  id?: string
  name: string
  slug?: string | null
  isActive?: boolean
  description?: string
}

type LiveUser = {
  id: string
  _id?: string
  name: string
  email: string
  role: string
  status?: string
  isActive?: boolean
  isBanned?: boolean
  sellerStatus?: string
  phone?: string
  createdAt?: string
  isDemo?: boolean
}

type LiveStore = {
  _id: string
  id?: string
  name: string
  slug?: string
  owner_id?: string | null
  status?: string
  commission_rate?: number
  commissionRate?: number
  design?: Record<string, unknown>
  profile?: { logo?: string; coverImage?: string }
  isDemo?: boolean
}

type LiveMediaAsset = {
  id: string
  original_name: string
  content_type: string
  size_bytes: number
  url: string
  created_at: string
}

type LiveBanner = {
  _id: string
  id?: string
  title: string
  subtitle?: string
  image?: string
  linkUrl?: string
  placement?: string
  status?: string
  sortOrder?: number
}

type LiveReview = {
  _id: string
  id?: string
  product_id?: string
  productName?: string
  user_name?: string
  title?: string
  comment?: string
  rating?: number
  status?: string
  created_at?: string
  createdAt?: string
  isDemo?: boolean
}

type LiveCoupon = {
  id: string
  _id?: string
  code: string
  name: string
  description?: string
  discount_type?: string
  discount_value?: number
  currency?: string
  minimum_order?: number
  max_redemptions?: number | null
  redemption_count?: number
  is_active?: boolean
  starts_at?: string | null
  ends_at?: string | null
}

type LiveReturn = {
  id: string
  _id?: string
  orderId?: string
  status: string
  reason?: string
  requestedAmount?: number
  resolutionNote?: string
  requestedAt?: string
}

type LiveDispute = {
  id: string
  _id?: string
  orderId?: string
  subject?: string
  description?: string
  category?: string
  status: string
  priority?: string
  resolution?: string
  created_at?: string
}

type LiveNotification = {
  id: string
  _id?: string
  user_id?: string
  title: string
  message: string
  type?: string
  isRead?: boolean
  createdAt?: string
  target?: string
  link?: string
}


const formatNumber = (value?: number) =>
  value == null || !Number.isFinite(Number(value)) ? "—" : Number(value).toLocaleString("tr-TR")

const formatMoney = (value?: number) =>
  value == null || !Number.isFinite(Number(value)) ? "—" : new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 2,
  }).format(Number(value))

const formatDate = (value?: string) => {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short" }).format(date)
}

const StatCard = ({
  label,
  value,
  hint,
  loading,
}: {
  label: string
  value?: string | number
  hint?: string
  loading: boolean
}) => (
  <div className="flex min-w-0 flex-col gap-y-1 rounded-md border px-3 py-2">
    <Text size="small" className="text-ui-fg-subtle">{label}</Text>
    {loading ? <Skeleton className="h-8 w-24" /> : (
      <span className="break-words text-lg font-semibold tabular-nums">{value ?? "—"}</span>
    )}
    {hint ? <Text size="xsmall" className="text-ui-fg-muted">{hint}</Text> : null}
  </div>
)

const LinkCard = ({
  title,
  description,
  href,
  action,
}: {
  title: string
  description: string
  href: string
  action: string
}) => (
  <Container className="flex flex-wrap items-center justify-between gap-3">
    <div className="flex min-w-0 flex-1 flex-col gap-y-1">
      <Text weight="plus">{title}</Text>
      <Text size="small" className="text-ui-fg-subtle">{description}</Text>
    </div>
    <div>
      <Button size="small" variant="secondary" asChild>
        <a href={href} target="_blank" rel="noopener noreferrer">{action}</a>
      </Button>
    </div>
  </Container>
)

const OrderedMerchandisePicker = ({
  label, values, options, max, busy, loading, error, retry, onChange,
}: {
  label: string
  values: string[]
  options: MerchandiseOption[]
  max: number
  busy: boolean
  loading: boolean
  error: boolean
  retry: () => void
  onChange: (next: string[]) => void
}) => (
  <div className="rounded-md border p-3 flex flex-col gap-2">
    <Heading level="h3">{label}</Heading>
    <Text size="xsmall" className="text-ui-fg-subtle">En fazla {max} kayıt. Boş liste otomatik seçime döner; artık yayında olmayan kayıtlar müşteriye gösterilmez.</Text>
    {loading ? <Text size="small">Yayındaki kayıtlar yükleniyor…</Text> : null}
    {error ? <div className="flex items-center gap-2"><Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı.</Text><Button size="small" variant="secondary" onClick={retry}>Tekrar dene</Button></div> : null}
    <label className="flex flex-col gap-1 text-sm">Listeden ekle ({values.length}/{max})
      <select value="" disabled={busy || loading || error || values.length >= max} onChange={event => onChange(appendMerchandiseId(values, event.target.value, options, max))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3">
        <option value="">Kayıt seç</option>
        {options.filter(option => !values.includes(option.id)).map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
      </select>
    </label>
    {values.length === 0 ? <Text size="small">Otomatik seçim</Text> : null}
    <ol className="flex flex-col gap-2">
      {values.map((id, index) => {
        const name = options.find(option => option.id === id)?.name || "Kayıtlı seçim (bu sayfada yok): " + id
        return (
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2" key={id}>
            <Text size="small">{index + 1}. {name}</Text>
            <div className="flex gap-1">
              <Button size="small" variant="secondary" aria-label={name + " yukarı taşı"} disabled={busy || index === 0} onClick={() => onChange(moveWidget(values, id, values[index - 1]))}>↑</Button>
              <Button size="small" variant="secondary" aria-label={name + " aşağı taşı"} disabled={busy || index === values.length - 1} onClick={() => onChange(moveWidget(values, id, values[index + 1]))}>↓</Button>
              <Button size="small" variant="secondary" aria-label={name + " kaldır"} disabled={busy} onClick={() => onChange(values.filter(value => value !== id))}>Kaldır</Button>
            </div>
          </li>
        )
      })}
    </ol>
    <Button size="small" variant="secondary" disabled={busy || values.length === 0} onClick={() => onChange([])}>Otomatik seçime dön</Button>
  </div>
)

const WorkspacePane = ({ id, active, children }: { id: PopitryWorkspace; active: PopitryWorkspace; children: ReactNode }) => (
  <section aria-label={POPITRY_WORKSPACES.find(item => item.id === id)?.label} data-workspace={id} hidden={id !== active} className={id === active ? "flex min-w-0 flex-col gap-y-4" : "hidden"}>{children}</section>
)

const TaskPane = ({ id, active, children }: { id: string; active: string; children: ReactNode }) => (
  <section data-task={id} hidden={id !== active} className={id === active ? "flex min-w-0 flex-col gap-y-3" : "hidden"}>{children}</section>
)
const TaskNav = ({ workspace, active }: { workspace: PopitryWorkspace; active: string }) => (
  <nav aria-label="Bölüm içi kısayollar" className="flex flex-wrap items-center gap-2 rounded-lg border bg-ui-bg-base p-2">
    {POPITRY_TASKS[workspace].map(item => <Link key={item.id} to={{ hash: "#" + item.id }} aria-current={active === item.id ? "location" : undefined} className={active === item.id ? "rounded-md bg-ui-bg-subtle-hover px-3 py-2 text-sm font-semibold text-ui-fg-base" : "rounded-md px-3 py-2 text-sm text-ui-fg-subtle hover:bg-ui-bg-subtle hover:text-ui-fg-base"}>{item.label}</Link>)}
    {workspace === "site" ? <Link to="/popitry/editor" className="rounded-md px-3 py-2 text-sm text-ui-fg-interactive hover:bg-ui-bg-subtle">Ayrıntılı görsel düzenleyici</Link> : null}
  </nav>
)

const EntityPagination = ({ label, value, page, limit, onPage, loading }: {
  label: string; value: unknown; page: number; limit: number; onPage: (page: number) => void; loading: boolean
}) => {
  const window = pageWindow(value, page, limit)
  if (loading) return null
  if (!window) return value ? <Text size="xsmall" className="text-ui-fg-subtle">Sayfa bilgisi doğrulanamadı.</Text> : null
  return <nav aria-label={label + " sayfaları"} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
    <Text size="xsmall" className="text-ui-fg-subtle">{window.page > window.totalPages ? "Bu sayfa artık boş; önceki sayfaya dön" : `Sayfa ${window.page} / ${window.totalPages}`} · {window.total} API kaydı{window.total === 1000 ? " (API ilk 1000 kayıtla sınırlı)" : ""}</Text>
    <div className="flex gap-2">
      <Button size="small" variant="secondary" disabled={!window.canPrev} onClick={() => onPage(page - 1)}>Önceki</Button>
      <Button size="small" variant="secondary" disabled={!window.canNext} onClick={() => onPage(page + 1)}>Sonraki</Button>
    </div>
  </nav>
}

const PopitryControlCenterPage = () => {
  const location = useLocation()
  const [adminToken, setAdminToken] = useState<string | null>(() => getPopitryAdminToken())
  const [includeArchive, setIncludeArchive] = useState(false)
  const ssoAutoAttempted = useRef(false)
  const [ssoBusy, setSsoBusy] = useState(false)
  const [ssoError, setSsoError] = useState("")
  const [twoFactorToken, setTwoFactorToken] = useState("")
  const [twoFactorCode, setTwoFactorCode] = useState("")
  const [revokeBusy, setRevokeBusy] = useState(false)
  const [maintenanceMode, setMaintenanceMode] = useState(false)
  const [maintenanceTitle, setMaintenanceTitle] = useState("Sistem Bakımda")
  const [maintenanceMessage, setMaintenanceMessage] = useState("Daha iyi bir alışveriş deneyimi sunabilmek için kısa süreli bakım yapıyoruz.")
  const [appKillSwitch, setAppKillSwitch] = useState(false)
  const [siteName, setSiteName] = useState("Popitry")
  const [logoUrl, setLogoUrl] = useState("")
  const [faviconUrl, setFaviconUrl] = useState("")
  const [appIconUrl, setAppIconUrl] = useState("")
  const [headerBrandName, setHeaderBrandName] = useState("Popitry")
  const [headerSearchPlaceholder, setHeaderSearchPlaceholder] = useState("Ürün, kategori veya marka ara")
  const [headerShowFavorites, setHeaderShowFavorites] = useState(true)
  const [headerShowNotifications, setHeaderShowNotifications] = useState(true)
  const [headerShowCart, setHeaderShowCart] = useState(true)
  const [webWidgetOrder, setWebWidgetOrder] = useState<string[]>([])
  const [webOrderTouched, setWebOrderTouched] = useState(false)
  const [webShowHero, setWebShowHero] = useState(true)
  const [useCmsHeroImageLink, setUseCmsHeroImageLink] = useState(false)
  const [webShowFeaturedProducts, setWebShowFeaturedProducts] = useState(true)
  const [webShowCategories, setWebShowCategories] = useState(true)
  const [webShowRecentProducts, setWebShowRecentProducts] = useState(true)
  const [webHeroProductId, setWebHeroProductId] = useState("")
  const [webHeroSideProductId, setWebHeroSideProductId] = useState("")
  const [heroProductPage, setHeroProductPage] = useState(1)
  const [featuredProductIds, setFeaturedProductIds] = useState<string[]>([])
  const [homeCategoryIds, setHomeCategoryIds] = useState<string[]>([])
  const [webLayoutBusy, setWebLayoutBusy] = useState(false)
  const [webLayoutMessage, setWebLayoutMessage] = useState("")
  const dragWidget = useRef<string | null>(null)
  const [webPreviewOpen, setWebPreviewOpen] = useState(false)
  const [webPreviewConnected, setWebPreviewConnected] = useState(false)
  const [webPreviewWidth, setWebPreviewWidth] = useState(390)
  const webPreviewRef = useRef<HTMLIFrameElement>(null)
  const [siteDescription, setSiteDescription] = useState("")
  const [announcementText, setAnnouncementText] = useState("")
  const [splashEnabled, setSplashEnabled] = useState(false)
  // Undefined retains the existing web-on default without materializing a new setting.
  const [splashShowOnWeb, setSplashShowOnWeb] = useState<boolean | undefined>(undefined)
  const [splashTitle, setSplashTitle] = useState("")
  const [splashBadge, setSplashBadge] = useState("")
  const [splashSubtitle, setSplashSubtitle] = useState("")
  const [splashImage, setSplashImage] = useState("")
  const [splashMediaMessage, setSplashMediaMessage] = useState("")
  const [splashBackgroundColor, setSplashBackgroundColor] = useState("#0A0A14")
  const [splashGradientColor, setSplashGradientColor] = useState("#1E1B4B")
  const [splashAccentColor, setSplashAccentColor] = useState("#A855F7")
  const [splashDurationSeconds, setSplashDurationSeconds] = useState(3)
  const [siteSaveBusy, setSiteSaveBusy] = useState(false)
  const [siteSaveMessage, setSiteSaveMessage] = useState("")
  const siteDraftBase = useRef<SiteControlSnapshot | null>(null)
  const [siteDraftConflict, setSiteDraftConflict] = useState(false)
  const siteControlDraft: SiteControlValues = {
    siteName, logoUrl, faviconUrl, appIconUrl, siteDescription, announcementText,
    maintenanceMode, maintenanceTitle, maintenanceMessage, appKillSwitch,
    homeHeader: { brandName: headerBrandName, searchPlaceholder: headerSearchPlaceholder,
      showFavorites: headerShowFavorites, showNotifications: headerShowNotifications, showCart: headerShowCart },
    splashScreen: { enabled: splashEnabled, showOnWeb: splashShowOnWeb, title: splashTitle,
      badge: splashBadge, subtitle: splashSubtitle, image: splashImage, backgroundColor: splashBackgroundColor,
      gradientColor: splashGradientColor, accentColor: splashAccentColor, durationSeconds: splashDurationSeconds },
  }
  const currentSiteDraft = useRef(siteControlDraft)
  currentSiteDraft.current = siteControlDraft
  const adoptSiteControls = (snapshot: SiteControlSnapshot) => {
    const value = snapshot.values, header = value.homeHeader, splash = value.splashScreen
    siteDraftBase.current = snapshot
    setSiteDraftConflict(false)
    setSiteName(value.siteName)
    setLogoUrl(value.logoUrl)
    setFaviconUrl(value.faviconUrl)
    setAppIconUrl(value.appIconUrl)
    setSiteDescription(value.siteDescription)
    setAnnouncementText(value.announcementText)
    setHeaderBrandName(header.brandName)
    setHeaderSearchPlaceholder(header.searchPlaceholder)
    setHeaderShowFavorites(header.showFavorites)
    setHeaderShowNotifications(header.showNotifications)
    setHeaderShowCart(header.showCart)
    setMaintenanceMode(value.maintenanceMode)
    setMaintenanceTitle(value.maintenanceTitle)
    setMaintenanceMessage(value.maintenanceMessage)
    setAppKillSwitch(value.appKillSwitch)
    setSplashEnabled(splash.enabled)
    setSplashShowOnWeb(splash.showOnWeb)
    setSplashTitle(splash.title)
    setSplashBadge(splash.badge)
    setSplashSubtitle(splash.subtitle)
    setSplashImage(splash.image)
    setSplashBackgroundColor(splash.backgroundColor)
    setSplashGradientColor(splash.gradientColor)
    setSplashAccentColor(splash.accentColor)
    setSplashDurationSeconds(splash.durationSeconds)
  }
  useEffect(() => {
    siteDraftBase.current = null
    setSiteDraftConflict(false)
  }, [adminToken])
  const [themePrimaryColor, setThemePrimaryColor] = useState("#111111")
  const [themeSecondaryColor, setThemeSecondaryColor] = useState("#6B7280")
  const [themeAccentColor, setThemeAccentColor] = useState("#9CA3AF")
  const [themeFontFamily, setThemeFontFamily] = useState("Poppins")
  const [themeButtonRadius, setThemeButtonRadius] = useState("16")
  const [themeCardRadius, setThemeCardRadius] = useState("16")
  const [themeDarkMode, setThemeDarkMode] = useState(false)
  const sendWebPreview = useCallback(() => {
    webPreviewRef.current?.contentWindow?.postMessage({
      type: "popitry-preview-settings",
      homeHeader: { brandName: headerBrandName, searchPlaceholder: headerSearchPlaceholder,
        showFavorites: headerShowFavorites, showNotifications: headerShowNotifications,
        showCart: headerShowCart, webWidgetOrder, showHero: webShowHero, useCmsHeroImageLink, showFeaturedProducts: webShowFeaturedProducts, showCategories: webShowCategories, showRecentProducts: webShowRecentProducts, heroProductId: webHeroProductId, heroSideProductId: webHeroSideProductId, featuredProductIds, homeCategoryIds, webAnnouncementText: announcementText,
        webLogoUrl: logoUrl, webFaviconUrl: faviconUrl },
      theme: { primaryColor: themePrimaryColor, secondaryColor: themeSecondaryColor,
        accentColor: themeAccentColor, fontFamily: themeFontFamily, buttonRadius: Number(themeButtonRadius),
        cardRadius: Number(themeCardRadius), darkModeEnabled: themeDarkMode },
    }, new URL(CUSTOMER_STORE_URL).origin)
  }, [headerBrandName, headerSearchPlaceholder, headerShowFavorites, headerShowNotifications, headerShowCart,
    webWidgetOrder, webShowHero, useCmsHeroImageLink, webShowFeaturedProducts, webShowCategories, webShowRecentProducts, webHeroProductId, webHeroSideProductId, featuredProductIds, homeCategoryIds, announcementText, logoUrl, faviconUrl, themePrimaryColor, themeSecondaryColor,
    themeAccentColor, themeFontFamily, themeButtonRadius, themeCardRadius, themeDarkMode])
  const activeWorkspace = adminToken ? popitryWorkspaceForHash(location.hash) : "overview"
  const activeTask = popitryTaskForHash(adminToken ? location.hash : "#overview")
  useEffect(() => {
    if (!adminToken) return
    const frame = requestAnimationFrame(() => {
      if (["#web-widget-editor", "#connection-details", "#maintenance-settings", "#mobile-splash-settings", "#logistics-settings", "#payment-settings", "#new-seller"].includes(location.hash)) {
        const target = document.getElementById(location.hash.slice(1))
        if (target instanceof HTMLDetailsElement) target.open = true
        target?.scrollIntoView({ block: "start" })
      } else document.getElementById("popitry-workspace-top")?.scrollIntoView({ block: "start" })
    })
    return () => cancelAnimationFrame(frame)
  }, [location.hash, adminToken])
  useEffect(() => {
    if (!webPreviewOpen) return
    sendWebPreview()
    const onReady = (event: MessageEvent) => {
      if (event.origin === new URL(CUSTOMER_STORE_URL).origin &&
        event.source === webPreviewRef.current?.contentWindow && event.data?.type === "popitry-preview-ready") {
        setWebPreviewConnected(true)
        sendWebPreview()
      }
    }
    window.addEventListener("message", onReady)
    return () => window.removeEventListener("message", onReady)
  }, [webPreviewOpen, sendWebPreview])

  const [themeSaveBusy, setThemeSaveBusy] = useState(false)
  const [themeSaveMessage, setThemeSaveMessage] = useState("")
  const [codEnabled, setCodEnabled] = useState(true)
  const [codMaxOrderTotal, setCodMaxOrderTotal] = useState("0")
  const [paymentSaveBusy, setPaymentSaveBusy] = useState(false)
  const [paymentSaveMessage, setPaymentSaveMessage] = useState("")
  const [taxRateInput, setTaxRateInput] = useState("10")
  const [shippingPriceInput, setShippingPriceInput] = useState("100")
  const [freeShippingInput, setFreeShippingInput] = useState("400")
  const [shippingMinDaysInput, setShippingMinDaysInput] = useState("1")
  const [shippingMaxDaysInput, setShippingMaxDaysInput] = useState("3")
  const [logisticsSaveBusy, setLogisticsSaveBusy] = useState(false)
  const [logisticsSaveMessage, setLogisticsSaveMessage] = useState("")
  const [popiProvider, setPopiProvider] = useState("openai-compatible")
  const [popiBaseUrl, setPopiBaseUrl] = useState("https://api.openai.com/v1")
  const [popiModel, setPopiModel] = useState("")
  const [popiApiKey, setPopiApiKey] = useState("")
  const [popiHealthPath, setPopiHealthPath] = useState("/models")
  const [popiConfigMessage, setPopiConfigMessage] = useState("")
  const [popiConfigBusy, setPopiConfigBusy] = useState(false)
  const [popiChatInput, setPopiChatInput] = useState("")
  const [popiChatMessages, setPopiChatMessages] = useState<PopiChatMessage[]>([])
  const [popiChatError, setPopiChatError] = useState("")
  const [popiChatBusy, setPopiChatBusy] = useState(false)
  const [staffActionMessage, setStaffActionMessage] = useState("")
  const [staffBusyId, setStaffBusyId] = useState("")
  const [liveProductPage, setLiveProductPage] = useState(1)
  const [liveOrderPage, setLiveOrderPage] = useState(1)
  const [liveCategoryPage, setLiveCategoryPage] = useState(1)
  const [liveStorePage, setLiveStorePage] = useState(1)
  useEffect(() => {
    setLiveProductPage(1); setLiveOrderPage(1); setLiveCategoryPage(1); setLiveStorePage(1)
  }, [adminToken])
  const [productDialogOpen, setProductDialogOpen] = useState(false)
  const [productEditId, setProductEditId] = useState("")
  const [productName, setProductName] = useState("")
  const [productSku, setProductSku] = useState("")
  const [productDescription, setProductDescription] = useState("")
  const [productPrice, setProductPrice] = useState("")
  const [productSalePrice, setProductSalePrice] = useState("")
  const [productStock, setProductStock] = useState("0")
  const [productStatus, setProductStatus] = useState("active")
  const [productCategoryId, setProductCategoryId] = useState("")
  const [productStoreId, setProductStoreId] = useState("")
  const [productImageUrl, setProductImageUrl] = useState("")
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
  const [mediaUploadBusy, setMediaUploadBusy] = useState(false)
  const [mediaMessage, setMediaMessage] = useState("")
  const [categoryName, setCategoryName] = useState("")
  const [categoryEditId, setCategoryEditId] = useState("")
  const [categoryActionBusyId, setCategoryActionBusyId] = useState("")
  const [categorySaveBusy, setCategorySaveBusy] = useState(false)
  const [categoryMessage, setCategoryMessage] = useState("")
  const [productSaveBusy, setProductSaveBusy] = useState(false)
  const [productMessage, setProductMessage] = useState("")
  const [orderStatusDrafts, setOrderStatusDrafts] = useState<Record<string, string>>({})
  const [orderCarrier, setOrderCarrier] = useState("")
  const [orderTracking, setOrderTracking] = useState("")
  const [orderSaveBusyId, setOrderSaveBusyId] = useState("")
  const [commerceMessage, setCommerceMessage] = useState("")
  const [bannerTitle, setBannerTitle] = useState("")
  const [bannerImage, setBannerImage] = useState("")
  const [bannerTarget, setBannerTarget] = useState("")
  const [bannerPlacement, setBannerPlacement] = useState("home")
  const [bannerSaveBusy, setBannerSaveBusy] = useState(false)
  const [bannerMessage, setBannerMessage] = useState("")
  const [reviewActionBusyId, setReviewActionBusyId] = useState("")
  const [reviewMessage, setReviewMessage] = useState("")
  const [couponCode, setCouponCode] = useState("")
  const [couponName, setCouponName] = useState("")
  const [couponDescription, setCouponDescription] = useState("")
  const [couponType, setCouponType] = useState("percentage")
  const [couponValue, setCouponValue] = useState("10")
  const [couponMinimumOrder, setCouponMinimumOrder] = useState("0")
  const [couponMaxRedemptions, setCouponMaxRedemptions] = useState("")
  const [couponSaveBusy, setCouponSaveBusy] = useState(false)
  const [couponActionBusyId, setCouponActionBusyId] = useState("")
  const [couponMessage, setCouponMessage] = useState("")
  const [returnActionBusyId, setReturnActionBusyId] = useState("")
  const [returnMessage, setReturnMessage] = useState("")
  const [refundReferences, setRefundReferences] = useState<Record<string, string>>({})
  const [disputeActionBusyId, setDisputeActionBusyId] = useState("")
  const [disputeMessage, setDisputeMessage] = useState("")
  const [disputeStatusDrafts, setDisputeStatusDrafts] = useState<Record<string, string>>({})
  const [disputePriorityDrafts, setDisputePriorityDrafts] = useState<Record<string, string>>({})
  const [disputeResolutionDrafts, setDisputeResolutionDrafts] = useState<Record<string, string>>({})
  const [notificationTitle, setNotificationTitle] = useState("")
  const [notificationBody, setNotificationBody] = useState("")
  const [notificationTarget, setNotificationTarget] = useState("all")
  const [notificationLink, setNotificationLink] = useState("")
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [notificationMessage, setNotificationMessage] = useState("")
  const [userRoleFilter, setUserRoleFilter] = useState("all")
  const [userSearch, setUserSearch] = useState("")
  const [userActionBusyId, setUserActionBusyId] = useState("")
  const [userMessage, setUserMessage] = useState("")
  const [sellerName, setSellerName] = useState("")
  const [sellerEmail, setSellerEmail] = useState("")
  const [sellerOwnerName, setSellerOwnerName] = useState("")
  const [sellerTaxNumber, setSellerTaxNumber] = useState("")
  const [sellerDescription, setSellerDescription] = useState("")
  const [sellerCommissionRate, setSellerCommissionRate] = useState("10")
  const [sellerTempPassword, setSellerTempPassword] = useState("")
  const [sellerTempPasswordFor, setSellerTempPasswordFor] = useState("")
  const [sellerPhone, setSellerPhone] = useState("")
  const [sellerCreateBusy, setSellerCreateBusy] = useState(false)
  const [storeEditId, setStoreEditId] = useState("")
  const [storeKycDetails, setStoreKycDetails] = useState<Record<string, unknown>>({})
  const [storeName, setStoreName] = useState("")
  const [storeSlug, setStoreSlug] = useState("")
  const [storeStatus, setStoreStatus] = useState("pending")
  const [storeCommission, setStoreCommission] = useState("0")
  const [storeLogo, setStoreLogo] = useState("")
  const [storeCover, setStoreCover] = useState("")
  const [storeSlogan, setStoreSlogan] = useState("")
  const [storeBadgeText, setStoreBadgeText] = useState("")
  const [storeBackgroundColor, setStoreBackgroundColor] = useState("#ffffff")
  const [storePrimaryColor, setStorePrimaryColor] = useState("#4f46e5")
  const [storeAccentColor, setStoreAccentColor] = useState("#06b6d4")
  const [storeTextColor, setStoreTextColor] = useState("#111827")
  const [storeSaveBusy, setStoreSaveBusy] = useState(false)
  const [storeMessage, setStoreMessage] = useState("")
  const [storeMediaMessage, setStoreMediaMessage] = useState("")
  const [automationName, setAutomationName] = useState("")
  const [automationTrigger, setAutomationTrigger] = useState("order.status_changed")
  const [automationTitle, setAutomationTitle] = useState("")
  const [automationBody, setAutomationBody] = useState("")
  const [automationSaveBusy, setAutomationSaveBusy] = useState(false)
  const [automationActionBusyId, setAutomationActionBusyId] = useState("")
  const [automationMessage, setAutomationMessage] = useState("")
  const [automationRuns, setAutomationRuns] = useState<AutomationRun[]>([])
  const [automationRunsFor, setAutomationRunsFor] = useState("")
  const [automationRunsError, setAutomationRunsError] = useState("")

  async function adminRequest<T>(
    endpoint: string,
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET",
    body?: unknown,
  ): Promise<T> {
    if (!adminToken) throw new Error("Önce Popitry yönetici hesabına bağlan.")
    const response = await fetch(ADMINIUM_FUNCTION_URL + endpoint, {
      method,
      headers: {
        apikey: ADMINIUM_PUBLISHABLE_KEY,
        authorization: "Bearer " + adminToken,
        accept: "application/json",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    })
    const payload = await response.json().catch(() => ({}))
    if (response.status === 401) {
      try { clearPopitryAdminToken() } catch {}
      ssoAutoAttempted.current = false
      setAdminToken(null)
      throw new Error("Yönetici oturumu sona erdi. Yeniden bağlan.")
    }
    if (!response.ok) {
      throw new Error(payload?.message || `API isteği başarısız (HTTP ${response.status}).`)
    }
    return payload as T
  }

  async function readEntityPage<T>(endpoint: string, page: number, limit: number): Promise<EntityListResponse<T>> {
    const result = await adminRequest<EntityListResponse<T>>(endpoint + "?limit=" + limit + "&page=" + page)
    if (!pageWindow(result, page, limit)) throw new Error("Kayıt sayfası doğrulanamadı.")
    return result
  }

  const {
    data: dashboard,
    isPending: dashboardLoading,
    isError: dashboardError,
    error: dashboardErrorValue,
    refetch: refetchDashboard,
    isFetching: dashboardFetching,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-dashboard", adminToken],
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/dashboard/stats", {
        method: "GET",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          authorization: "Bearer " + adminToken,
          accept: "application/json",
        },
        cache: "no-store",
      })
      const payload = await response.json()
      if (response.status === 401) {
        try { clearPopitryAdminToken() } catch {}
        ssoAutoAttempted.current = false
      setAdminToken(null)
        throw new Error("Popitry yönetici oturumu sona erdi. Yeniden bağlan.")
      }
      if (!response.ok) {
        throw new Error(payload?.message || "Canlı mağaza verileri alınamadı.")
      }
      return payload as DashboardResponse
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: mercuryHealth,
    isPending: mercuryHealthLoading,
    isError: mercuryHealthError,
    isFetching: mercuryHealthFetching,
    refetch: refetchMercuryHealth,
  } = useQuery({
    queryKey: ["popitry-control-center", "mercury-api-health"],
    queryFn: ({ signal }) => readMercuryHealth(window.location.origin, backendUrl, signal),
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const connectPopitry = useCallback(async () => {
    setSsoBusy(true)
    setSsoError("")
    try {
      const result = await sdk.client.fetch<SsoResponse>("/admin/popitry/sso", {
        method: "POST",
      })
      if (result.requires2FA && result.tempToken) {
        setTwoFactorToken(result.tempToken)
        setTwoFactorCode("")
        return
      }
      if (!result.token) throw new Error(result.message || "Popitry yönetici oturumu kurulamadı.")
      savePopitryAdminToken(result.token, result.expiresIn)
      setAdminToken(result.token)
      setTwoFactorToken("")
    } catch (error) {
      setSsoError(error instanceof Error ? error.message : "Popitry bağlantısı kurulamadı.")
    } finally {
      setSsoBusy(false)
    }
  }, [])

  useEffect(() => {
    if (adminToken || ssoAutoAttempted.current || ssoBusy || twoFactorToken) return
    ssoAutoAttempted.current = true
    void connectPopitry()
  }, [adminToken, ssoBusy, twoFactorToken, connectPopitry])

  const submitTwoFactor = async () => {
    if (!twoFactorToken || !/^[0-9]{6}$/.test(twoFactorCode.trim())) {
      setSsoError("Altı haneli doğrulama kodunu gir.")
      return
    }
    setSsoBusy(true)
    setSsoError("")
    try {
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/auth/login/2fa", {
        method: "POST",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({ tempToken: twoFactorToken, code: twoFactorCode.trim() }),
      })
      const result = await response.json()
      if (!response.ok || !result.token) {
        throw new Error(result?.message || "İki aşamalı doğrulama başarısız.")
      }
      savePopitryAdminToken(result.token, result.expiresIn)
      setAdminToken(result.token)
      setTwoFactorToken("")
      setTwoFactorCode("")
    } catch (error) {
      setSsoError(error instanceof Error ? error.message : "Doğrulama tamamlanamadı.")
    } finally {
      setSsoBusy(false)
    }
  }

  const closeEditorSession = async () => {
    if (!adminToken) return
    setRevokeBusy(true)
    setSsoError("")
    try {
      await sdk.client.fetch("/admin/popitry/sso/revoke", {
        method: "POST",
        body: { token: adminToken },
      })
    } catch (error) {
      setSsoError(error instanceof Error ? error.message : "Oturum kapatılamadı.")
      setRevokeBusy(false)
      return
    }
    try { clearPopitryAdminToken() } catch {}
    setAdminToken(null)
    setWebPreviewOpen(false)
    setWebPreviewConnected(false)
    setRevokeBusy(false)
    await refetchDashboard()
  }

  const {
    data: salesAnalytics,
    isPending: salesAnalyticsLoading,
    isError: salesAnalyticsError,
    error: salesAnalyticsErrorValue,
    refetch: refetchSalesAnalytics,
    isFetching: salesAnalyticsFetching,
  } = useQuery({
    queryKey: ["popitry-control-center", "sales-analytics", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "overview"),
    queryFn: async () => {
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/analytics/summary?days=30", {
        method: "GET",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          authorization: "Bearer " + adminToken,
          accept: "application/json",
        },
        cache: "no-store",
      })
      const payload = await response.json()
      if (response.status === 401) {
        try { clearPopitryAdminToken() } catch {}
        ssoAutoAttempted.current = false
      setAdminToken(null)
        throw new Error("Yönetici oturumu sona erdi. Tekrar bağlan.")
      }
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.message || "Satış analitiği alınamadı.")
      }
      return payload as SalesAnalyticsResponse
    },
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  })

  const {
    data: securityStats,
    isPending: securityLoading,
    isError: securityError,
    refetch: refetchSecurity,
  } = useQuery({
    queryKey: ["popitry-control-center", "security", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "system"),
    queryFn: () => adminRequest<SecurityStatsResponse>("/api/security/stats"),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: financeSummary,
    isPending: financeLoading,
    isError: financeError,
    refetch: refetchFinance,
  } = useQuery({
    queryKey: ["popitry-control-center", "finance", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "orders"),
    queryFn: () => adminRequest<FinanceSummaryResponse>("/api/finance/summary"),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: integrations,
    isPending: integrationsLoading,
    isError: integrationsError,
    refetch: refetchIntegrations,
  } = useQuery({
    queryKey: ["popitry-control-center", "integrations", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "system"),
    queryFn: () => adminRequest<IntegrationsResponse>("/api/admin-v2/integrations"),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: automations,
    isPending: automationsLoading,
    isError: automationsError,
    refetch: refetchAutomations,
  } = useQuery({
    queryKey: ["popitry-control-center", "automations", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "system"),
    queryFn: async () => {
      const response = await adminRequest<AutomationsResponse>("/api/admin-v2/automations")
      return { success: true, data: readAutomationFlows<AutomationInfo>(response) }
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: team,
    isPending: teamLoading,
    isError: teamError,
    refetch: refetchTeam,
  } = useQuery({
    queryKey: ["popitry-control-center", "team", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "system"),
    queryFn: () => adminRequest<StaffResponse>("/api/admin-v2/staff?limit=100"),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: liveProducts,
    isPending: liveProductsLoading,
    isError: liveProductsError,
    refetch: refetchLiveProducts,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-products", adminToken, liveProductPage],
    enabled: Boolean(adminToken && activeWorkspace === "catalog"),
    queryFn: () => readEntityPage<LiveProduct>("/api/products", liveProductPage, 50),
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: liveOrders,
    isPending: liveOrdersLoading,
    isError: liveOrdersError,
    refetch: refetchLiveOrders,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-orders", adminToken, liveOrderPage],
    enabled: Boolean(adminToken && activeWorkspace === "orders"),
    queryFn: () => readEntityPage<LiveOrder>("/api/orders", liveOrderPage, 12),
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: liveCategories,
    isPending: liveCategoriesLoading,
    isError: liveCategoriesError,
    refetch: refetchLiveCategories,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-categories", adminToken, liveCategoryPage],
    enabled: Boolean(adminToken && activeWorkspace === "catalog"),
    queryFn: () => readEntityPage<LiveCategory>("/api/categories", liveCategoryPage, 100),
    staleTime: 60_000,
    retry: 1,
  })

  const {
    data: liveStores,
    isPending: liveStoresLoading,
    isError: liveStoresError,
    refetch: refetchLiveStores,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-stores", adminToken, liveStorePage],
    enabled: Boolean(adminToken && activeWorkspace === "catalog"),
    queryFn: () => readEntityPage<LiveStore>("/api/stores", liveStorePage, 100),
    staleTime: 60_000,
    retry: 1,
  })

  // Product picker retains its first-page catalog independently of current
  // list pagination, and reads an explicitly selected existing store by id.
  const { data: storePicker, isPending: storePickerLoading } = useQuery({
    queryKey: ["popitry-control-center", "live-stores", adminToken, 1],
    enabled: Boolean(adminToken && productDialogOpen && liveStorePage !== 1),
    queryFn: () => readEntityPage<LiveStore>("/api/stores", 1, 100),
    staleTime: 20_000,
  })
  const { data: categoryPicker } = useQuery({
    queryKey: ["popitry-control-center", "live-categories", adminToken, 1],
    enabled: Boolean(adminToken && productDialogOpen && liveCategoryPage !== 1),
    queryFn: () => readEntityPage<LiveCategory>("/api/categories", 1, 100),
    staleTime: 20_000,
  })
  const { data: selectedStoreRecord, isPending: selectedStoreLoading } = useQuery({
    queryKey: ["popitry-control-center", "product-selected-store", adminToken, productStoreId],
    enabled: Boolean(adminToken && productDialogOpen && productStoreId),
    queryFn: () => adminRequest<{ success: boolean; data: LiveStore }>("/api/stores/" + encodeURIComponent(productStoreId)),
    staleTime: 20_000,
  })
  const {
    data: liveUsers,
    isPending: liveUsersLoading,
    isError: liveUsersError,
    refetch: refetchLiveUsers,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-users", adminToken, userRoleFilter, userSearch],
    enabled: Boolean(adminToken && activeWorkspace === "catalog"),
    queryFn: () => adminRequest<EntityListResponse<LiveUser>>(
      "/api/admin/users?role=" + encodeURIComponent(userRoleFilter) +
      "&search=" + encodeURIComponent(userSearch.trim()) + "&limit=50&page=1",
    ),
    staleTime: 20_000,
    retry: 1,
  })

  const {
    data: mediaAssets,
    isPending: mediaAssetsLoading,
    isError: mediaAssetsError,
    refetch: refetchMediaAssets,
  } = useQuery({
    queryKey: ["popitry-control-center", "media-assets", adminToken],
    enabled: Boolean(adminToken && (activeWorkspace === "site" || activeWorkspace === "catalog")),
    queryFn: () => adminRequest<EntityListResponse<LiveMediaAsset>>("/api/media/assets?limit=60&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveBanners,
    isPending: liveBannersLoading,
    isError: liveBannersError,
    refetch: refetchLiveBanners,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-banners", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "site"),
    queryFn: () => adminRequest<EntityListResponse<LiveBanner>>("/api/banners?limit=12&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveReviews,
    isPending: liveReviewsLoading,
    isError: liveReviewsError,
    refetch: refetchLiveReviews,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-reviews", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "catalog"),
    queryFn: () => adminRequest<EntityListResponse<LiveReview>>("/api/reviews?limit=50&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveCoupons,
    isPending: liveCouponsLoading,
    isError: liveCouponsError,
    refetch: refetchLiveCoupons,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-coupons", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "catalog"),
    queryFn: () => adminRequest<EntityListResponse<LiveCoupon>>("/api/coupons?limit=50&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveReturns,
    isPending: liveReturnsLoading,
    isError: liveReturnsError,
    refetch: refetchLiveReturns,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-returns", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "orders"),
    queryFn: () => adminRequest<EntityListResponse<LiveReturn>>("/api/returns?limit=50&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveDisputes,
    isPending: liveDisputesLoading,
    isError: liveDisputesError,
    refetch: refetchLiveDisputes,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-disputes", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "orders"),
    queryFn: () => adminRequest<EntityListResponse<LiveDispute>>("/api/disputes?limit=50&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveNotifications,
    isPending: liveNotificationsLoading,
    isError: liveNotificationsError,
    refetch: refetchLiveNotifications,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-notifications", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "system"),
    queryFn: () => adminRequest<EntityListResponse<LiveNotification>>("/api/notifications?limit=30&page=1"),
    staleTime: 20_000,
    retry: 1,
  })

  const {
    data: siteSettings,
    isPending: siteSettingsLoading,
    isError: siteSettingsError,
    error: siteSettingsErrorValue,
    refetch: refetchSiteSettings,
  } = useQuery({
    queryKey: ["popitry-control-center", "site-settings", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "site"),
    queryFn: async () => {
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/settings", {
        method: "GET",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          authorization: "Bearer " + adminToken,
          accept: "application/json",
        },
        cache: "no-store",
      })
      const payload = await response.json()
      if (response.status === 401) {
        try { clearPopitryAdminToken() } catch {}
        ssoAutoAttempted.current = false
      setAdminToken(null)
        throw new Error("Popitry yönetici oturumu sona erdi. Yeniden bağlan.")
      }
      if (!response.ok) throw new Error(payload?.message || "Site ayarları okunamadı.")
      return payload as SiteSettingsResponse
    },
    staleTime: 15_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: uiTheme,
    isPending: uiThemeLoading,
    isError: uiThemeError,
    refetch: refetchUiTheme,
  } = useQuery({
    queryKey: ["popitry-control-center", "ui-theme", adminToken],
    enabled: Boolean(adminToken && activeWorkspace === "site"),
    queryFn: () => adminRequest<UiThemeSettings>("/api/ui/theme"),
    staleTime: 15_000,
  })

  const popiIntegration = integrations?.integrations?.find((item) => item.integration_key === "popi")
  const popiReadiness = describePopiReadiness(popiIntegration)

  useEffect(() => {
    if (!uiTheme) return
    setThemePrimaryColor(uiTheme.primaryColor || "#111111")
    setThemeSecondaryColor(uiTheme.secondaryColor || "#6B7280")
    setThemeAccentColor(uiTheme.accentColor || "#9CA3AF")
    setThemeFontFamily(uiTheme.fontFamily || "Poppins")
    setThemeButtonRadius(String(uiTheme.buttonRadius ?? 16))
    setThemeCardRadius(String(uiTheme.cardRadius ?? 16))
    setThemeDarkMode(uiTheme.darkMode === true)
  }, [uiTheme])

  useEffect(() => {
    if (!popiIntegration) return
    setPopiProvider(popiIntegration.provider || "openai-compatible")
    setPopiBaseUrl(popiIntegration.base_url || "https://api.openai.com/v1")
    setPopiModel(popiIntegration.model || "")
    setPopiHealthPath(popiIntegration.config?.healthPath || "/models")
  }, [popiIntegration?.integration_key, popiIntegration?.provider, popiIntegration?.base_url, popiIntegration?.model, popiIntegration?.config?.healthPath])

  useEffect(() => {
    const settings = siteSettings?.settings
    if (!settings) return
    const incomingSiteDraft = readSiteControlSnapshot(settings)
    const reconcile = siteControlReconcile(siteDraftBase.current, siteControlDraft, incomingSiteDraft)
    if (reconcile === "adopt") adoptSiteControls(incomingSiteDraft)
    else setSiteDraftConflict(reconcile === "conflict")
    const header = settings.homeHeader || {}
    if (!webOrderTouched) {
      const layout = readWidgetLayout(header, ORIGINAL_WEB_ORDER, [])
      setWebWidgetOrder(layout.order)
      setWebShowHero(layout.showHero)
      setUseCmsHeroImageLink(layout.useCmsHeroImageLink === true)
      setWebShowFeaturedProducts(layout.showFeaturedProducts)
      setWebShowCategories(layout.showCategories)
      setWebShowRecentProducts(layout.showRecentProducts)
      setWebHeroProductId(layout.heroProductId || "")
      setWebHeroSideProductId(layout.heroSideProductId || "")
      setFeaturedProductIds(layout.featuredProductIds || [])
      setHomeCategoryIds(layout.homeCategoryIds || [])
    }
    const commerce = settings.commerce || {}
    const taxProfile = commerce.taxProfiles?.find((profile) => profile.countryCode?.toUpperCase() === "TR")
    const taxRule = taxProfile?.rules?.find((rule) => rule.isDefault === true) || taxProfile?.rules?.[0]
    setTaxRateInput(String(Number(taxRule?.rate ?? 10)))
    const shippingZone = commerce.shippingZones?.find((zone) => zone.countries?.some((country) => country.toUpperCase() === "TR"))
    const shippingMethod = shippingZone?.methods?.find((method) => method.code === "standard") || shippingZone?.methods?.[0]
    setShippingPriceInput(String(Number(shippingMethod?.price ?? 100)))
    setFreeShippingInput(String(Number(shippingMethod?.freeShippingThreshold ?? 400)))
    setShippingMinDaysInput(String(Number(shippingMethod?.minDeliveryDays ?? 1)))
    setShippingMaxDaysInput(String(Number(shippingMethod?.maxDeliveryDays ?? 3)))
    const cod = settings.commerce?.paymentMethods?.cash_on_delivery || {}
    setCodEnabled(cod.enabled !== false)
    setCodMaxOrderTotal(String(Number(cod.maxOrderTotal || 0)))
  }, [siteSettings])

  const saveLogisticsSettings = async () => {
    if (!adminToken) return
    const taxRate = Number(taxRateInput)
    const shippingPrice = Number(shippingPriceInput)
    const freeShippingThreshold = Number(freeShippingInput)
    const minDeliveryDays = Number(shippingMinDaysInput)
    const maxDeliveryDays = Number(shippingMaxDaysInput)
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100 ||
        !Number.isFinite(shippingPrice) || shippingPrice < 0 ||
        !Number.isFinite(freeShippingThreshold) || freeShippingThreshold < 0 ||
        !Number.isInteger(minDeliveryDays) || minDeliveryDays < 0 ||
        !Number.isInteger(maxDeliveryDays) || maxDeliveryDays < minDeliveryDays || maxDeliveryDays > 365) {
      setLogisticsSaveMessage("KDV %0-100, kargo tutarları pozitif ve teslimat günleri geçerli tam sayı olmalı.")
      return
    }
    setLogisticsSaveBusy(true)
    setLogisticsSaveMessage("")
    try {
      const commerce = siteSettings?.settings?.commerce || {}
      const taxProfiles = (commerce.taxProfiles || []).map((profile) => ({
        ...profile,
        rules: [...(profile.rules || [])],
      }))
      const trTaxIndex = taxProfiles.findIndex((profile) => profile.countryCode?.toUpperCase() === "TR")
      if (trTaxIndex >= 0) {
        const profile = taxProfiles[trTaxIndex]
        const rules = [...profile.rules]
        const ruleIndex = Math.max(0, rules.findIndex((rule) => rule.isDefault === true))
        const currentRule = rules[ruleIndex] || {}
        rules[ruleIndex] = {
          ...currentRule,
          code: currentRule.code || "standard",
          name: currentRule.name || "Genel KDV",
          rate: taxRate,
          isDefault: true,
          productType: currentRule.productType || "standard",
        }
        taxProfiles[trTaxIndex] = { ...profile, rules }
      } else {
        taxProfiles.push({
          countryCode: "TR",
          type: "vat",
          rules: [{ code: "standard", name: "Genel KDV", rate: taxRate, isDefault: true, productType: "standard" }],
        })
      }

      const shippingZones = (commerce.shippingZones || []).map((zone) => ({
        ...zone,
        countries: [...(zone.countries || [])],
        methods: [...(zone.methods || [])],
      }))
      const trZoneIndex = shippingZones.findIndex((zone) => zone.countries?.some((country) => country.toUpperCase() === "TR"))
      const updatedMethod = (current: { code?: string; name?: string; label?: string; [key: string]: unknown }) => ({
        ...current,
        code: current.code || "standard",
        name: current.name || "Standart Kargo",
        label: current.label || "Standart Kargo",
        price: shippingPrice,
        currency: "TRY",
        enabled: true,
        freeShippingThreshold,
        minDeliveryDays,
        maxDeliveryDays,
      })
      if (trZoneIndex >= 0) {
        const zone = shippingZones[trZoneIndex]
        const methods = [...zone.methods]
        const standardIndex = methods.findIndex((method) => method.code === "standard")
        if (standardIndex >= 0) {
          methods[standardIndex] = updatedMethod(methods[standardIndex])
        } else {
          methods.push(updatedMethod({ code: "standard", name: "Standart Kargo" }))
        }
        shippingZones[trZoneIndex] = { ...zone, methods }
      } else {
        shippingZones.push({
          countries: ["TR"],
          methods: [updatedMethod({ code: "standard", name: "Standart Kargo" })],
        })
      }

      const result = await saveSiteSettings(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        { commerce: { taxProfiles, shippingZones } },
      )
      setLogisticsSaveMessage(formatSaveVerification(result))
      if (result.adminReadback && result.publicReadback) await refetchSiteSettings()
    } catch (error) {
      setLogisticsSaveMessage(error instanceof Error ? error.message : "Kargo ve vergi ayarları kaydedilemedi.")
    } finally {
      setLogisticsSaveBusy(false)
    }
  }

  const savePaymentControls = async () => {
    if (!adminToken) return
    const maxOrderTotal = Number(codMaxOrderTotal)
    if (!Number.isFinite(maxOrderTotal) || maxOrderTotal < 0 || maxOrderTotal > 100000000) {
      setPaymentSaveMessage("Kapıda ödeme üst limiti 0–100.000.000 TL arasında olmalı.")
      return
    }
    if (!codEnabled && !window.confirm("Kapıda ödemeyi kapatmak mevcut müşterilerin ödeme seçeneklerinden kaldırır. Devam edilsin mi?")) return
    setPaymentSaveBusy(true)
    setPaymentSaveMessage("")
    try {
      const result = await saveSiteSettings(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        { commerce: { paymentMethods: { cash_on_delivery: { enabled: codEnabled, maxOrderTotal } } } },
      )
      setPaymentSaveMessage(formatSaveVerification(result))
      if (result.adminReadback && result.publicReadback) await refetchSiteSettings()
    } catch (error) {
      setPaymentSaveMessage(error instanceof Error ? error.message : "Ödeme ayarları kaydedilemedi.")
    } finally {
      setPaymentSaveBusy(false)
    }
  }

  const checkWebLayout = async (publish: boolean) => {
    if (!adminToken || !siteSettings?.settings || siteSettingsError || webLayoutBusy || (publish && !webOrderTouched)) return
    setWebLayoutBusy(true)
    setWebLayoutMessage("")
    try {
      const result = await (publish ? saveSiteSettings : verifySiteSettings)(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        layoutPayload({ order: webWidgetOrder, showHero: webShowHero, useCmsHeroImageLink, showFeaturedProducts: webShowFeaturedProducts, showCategories: webShowCategories, showRecentProducts: webShowRecentProducts, heroProductId: webHeroProductId, heroSideProductId: webHeroSideProductId, featuredProductIds, homeCategoryIds }),
      )
      setWebLayoutMessage(formatSaveVerification(result, publish ? "save" : "read"))
      if (result.adminReadback && result.publicReadback) {
        setWebOrderTouched(false)
        await refetchSiteSettings()
      }
    } catch (error) {
      setWebLayoutMessage(error instanceof Error ? error.message : publish ? "Ana sayfa düzeni kaydedilemedi." : "Ana sayfa düzeni doğrulanamadı.")
    } finally {
      setWebLayoutBusy(false)
    }
  }
  const saveWebLayout = () => checkWebLayout(true)
  const discardWebLayout = () => {
    const layout = readWidgetLayout(siteSettings?.settings?.homeHeader, ORIGINAL_WEB_ORDER, [])
    setWebWidgetOrder(layout.order)
    setWebShowHero(layout.showHero)
    setUseCmsHeroImageLink(layout.useCmsHeroImageLink === true)
    setWebShowFeaturedProducts(layout.showFeaturedProducts)
    setWebShowCategories(layout.showCategories)
    setWebShowRecentProducts(layout.showRecentProducts)
    setWebHeroProductId(layout.heroProductId || "")
    setWebHeroSideProductId(layout.heroSideProductId || "")
    setFeaturedProductIds(layout.featuredProductIds || [])
    setHomeCategoryIds(layout.homeCategoryIds || [])
    setWebOrderTouched(false)
    setWebLayoutMessage("")
  }

  const reloadSiteControls = async () => {
    if (siteSaveBusy) return
    const beforeReload = currentSiteDraft.current
    if (siteControlDirty(siteDraftBase.current, beforeReload) &&
      !window.confirm("Kaydedilmemiş site değişikliklerini bırakıp sunucudaki kayıtlı ayarları yükle?")) return
    setSiteSaveBusy(true)
    try {
      const read = await refetchSiteSettings()
      if (!read.isSuccess || !read.data?.settings) throw new Error("Kayıtlı ayarlar okunamadı.")
      if (siteControlDirty({ values: beforeReload, fingerprint: "" }, currentSiteDraft.current) &&
        siteControlDirty(siteDraftBase.current, currentSiteDraft.current)) {
        setSiteSaveMessage("Yenileme sırasında taslak değişti. Yeni değişiklikler korundu; yeni kayıt yapılmadı.")
        return
      }
      adoptSiteControls(readSiteControlSnapshot(read.data.settings))
      setSiteSaveMessage("Kayıtlı site ayarları yeniden okundu; yeni kayıt yapılmadı.")
    } catch (error) {
      setSiteSaveMessage(error instanceof Error ? error.message : "Kayıtlı ayarlar okunamadı.")
    } finally {
      setSiteSaveBusy(false)
    }
  }

  const saveSiteControls = async () => {
    if (!adminToken || !siteSettings?.settings || siteSettingsError || siteSaveBusy || !siteDraftBase.current) return
    const base = siteDraftBase.current
    if (!siteControlDirty(base, siteControlDraft)) {
      setSiteSaveMessage("Kaydedilecek site değişikliği yok. Yeni kayıt yapılmadı.")
      return
    }
    setSiteSaveBusy(true)
    setSiteSaveMessage("")
    try {
      // Preflight the exact existing settings API. A newer observed control
      // group must not be overwritten by a stale draft. This is not DB CAS.
      const fresh = await adminRequest<{ success?: boolean; settings?: SiteSettings }>("/api/settings", "GET")
      if (fresh?.success !== true || !fresh.settings || typeof fresh.settings !== "object" || Array.isArray(fresh.settings)) {
        throw new Error("Güncel site ayarları okunamadı; yeni kayıt yapılmadı.")
      }
      const latest = readSiteControlSnapshot(fresh.settings)
      const plan = planSiteControlSave(base, siteControlDraft, latest)
      if (plan.kind === "conflict") {
        setSiteDraftConflict(true)
        setSiteSaveMessage("Kayıtlı site ayarları bu taslaktan sonra değişti. Taslak korundu; yeni kayıt yapılmadı. Önce kayıtlı ayarları yeniden yükle.")
        return
      }
      if (plan.kind !== "save") {
        setSiteSaveMessage("Kaydedilecek site değişikliği yok. Yeni kayıt yapılmadı.")
        return
      }
      const payload = plan.payload
      if ((payload.maintenanceMode === true || payload.appKillSwitch === true) && !window.confirm(
        payload.appKillSwitch === true
          ? "ACİL DURDURMA: Müşteri uygulamasını bakım ekranına alacaksın. Devam etmek istiyor musun?"
          : "Bakım modunu açıp müşteri uygulamasını geçici olarak kapatmak istiyor musun?"
      )) return
      const result = await saveSiteSettings(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        payload,
      )
      setSiteSaveMessage(formatSaveVerification(result))
      if (result.adminReadback && result.publicReadback) {
        const read = await refetchSiteSettings()
        if (read.isSuccess && read.data?.settings &&
          !siteControlDirty({ values: siteControlDraft, fingerprint: "" }, currentSiteDraft.current)) {
          adoptSiteControls(readSiteControlSnapshot(read.data.settings))
        }
      }
    } catch (error) {
      setSiteSaveMessage("Site ayarı işlemi doğrulanamadı. Tekrar kaydetmeden önce kayıtlı ayarları kontrol et. " + (error instanceof Error ? error.message : ""))
    } finally {
      setSiteSaveBusy(false)
    }
  }

  const saveUiTheme = async () => {
    if (!adminToken || !uiTheme || uiThemeError) return
    const buttonRadius = Number(themeButtonRadius)
    const cardRadius = Number(themeCardRadius)
    if (!Number.isFinite(buttonRadius) || buttonRadius < 0 || buttonRadius > 80 || !Number.isFinite(cardRadius) || cardRadius < 0 || cardRadius > 80) {
      setThemeSaveMessage("Buton ve kart köşeleri 0–80 arasında olmalı.")
      return
    }
    setThemeSaveBusy(true)
    setThemeSaveMessage("")
    try {
      const result = await saveThemeSettings(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        {
          primaryColor: themePrimaryColor,
          secondaryColor: themeSecondaryColor,
          accentColor: themeAccentColor,
          fontFamily: themeFontFamily,
          buttonRadius,
          cardRadius,
          darkMode: themeDarkMode,
        },
      )
      setThemeSaveMessage(formatSaveVerification(result))
      if (result.adminReadback && result.publicReadback) await refetchUiTheme()
    } catch (error) {
      setThemeSaveMessage(error instanceof Error ? error.message : "Görünüm ayarları kaydedilemedi.")
    } finally {
      setThemeSaveBusy(false)
    }
  }

  const refreshAll = async () => {
    const current = activeWorkspace === "overview" ? [refetchSalesAnalytics]
      : activeWorkspace === "site" ? [refetchSiteSettings, refetchUiTheme, refetchLiveBanners, refetchMediaAssets]
      : activeWorkspace === "catalog" ? [refetchLiveProducts, refetchLiveCategories, refetchLiveStores, refetchLiveUsers, refetchMediaAssets, refetchLiveReviews, refetchLiveCoupons]
      : activeWorkspace === "orders" ? [refetchLiveOrders, refetchFinance, refetchLiveReturns, refetchLiveDisputes]
      : activeWorkspace === "system" ? [refetchSecurity, refetchIntegrations, refetchAutomations, refetchTeam, refetchLiveNotifications] : []
    await Promise.all([refetchMercuryHealth(), ...(adminToken ? [refetchDashboard(), ...current.map(read => read())] : [])])
  }

  const resetProductForm = () => {
    setProductEditId("")
    setProductName("")
    setProductSku("")
    setProductDescription("")
    setProductPrice("")
    setProductSalePrice("")
    setProductStock("0")
    setProductStatus("active")
    setProductCategoryId("")
    setProductStoreId("")
    setProductImageUrl("")
    setProductMessage("")
  }

  const openProductForm = (product?: LiveProduct) => {
    if (product && !mayManageRecord(product)) return
    resetProductForm()
    if (product) {
      setProductEditId(product._id || product.id || "")
      setProductName(product.name || "")
      setProductSku(product.sku || "")
      setProductDescription(product.description || "")
      setProductPrice(String(product.price ?? ""))
      setProductSalePrice(String(product.salePrice ?? product.sale_price ?? ""))
      setProductStock(String(product.stock ?? product.stock_available ?? 0))
      setProductStatus(product.status || "active")
      setProductCategoryId(product.category_id !== undefined ? product.category_id || "" : product.category || "")
      setProductStoreId(product.store_id || "")
      setProductImageUrl(product.imageUrl || product.image || "")
    }
    setProductDialogOpen(true)
  }

  const uploadMediaAsset = async (
    file: File,
    onUploaded: (url: string) => void,
    setMessage: (message: string) => void,
    destination: string,
  ) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"]
    if (!allowed.includes(file.type) || file.size > 4 * 1024 * 1024) {
      setMessage("JPEG, PNG, WebP veya GIF dosyası seç. En fazla 4 MB.")
      return
    }
    setMediaUploadBusy(true)
    setMessage("")
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ""))
        reader.onerror = () => reject(new Error("Dosya okunamadı."))
        reader.readAsDataURL(file)
      })
      const dataBase64 = dataUrl.split(",")[1] || ""
      const result = await adminRequest<{ success: boolean; data: LiveMediaAsset }>(
        "/api/media/assets",
        "POST",
        { fileName: file.name, contentType: file.type, dataBase64 },
      )
      onUploaded(result.data.url)
      setMessage("Görsel medya kütüphanesine yüklendi ve " + destination + " seçildi.")
      await refetchMediaAssets()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Görsel yüklenemedi.")
    } finally {
      setMediaUploadBusy(false)
    }
  }

  const uploadProductMedia = (file: File) =>
    uploadMediaAsset(file, setProductImageUrl, setMediaMessage, "ürüne")

  const saveLiveProduct = async () => {
    const price = Number(productPrice)
    const stock = Number(productStock)
    const salePrice = productSalePrice.trim() === "" ? null : Number(productSalePrice)
    if (!productName.trim() || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
      setProductMessage("Ürün adı, geçerli fiyat ve sıfır veya daha büyük tam sayı stok gerekli.")
      return
    }
    if (salePrice !== null && (!Number.isFinite(salePrice) || salePrice < 0 || salePrice > price)) {
      setProductMessage("İndirimli fiyat normal fiyattan yüksek olamaz.")
      return
    }
    setProductSaveBusy(true)
    setProductMessage("")
    try {
      const selectedStore = selectableStores.find((store) => (store._id || store.id) === productStoreId)
      if ((!productEditId || productStoreId) && !selectedStore) {
        setProductMessage("Ürün için geçerli bir mağaza kaydı seç; mağaza doğrulanmadan kayıt yapılmadı.")
        return
      }
      const payload = {
        name: productName.trim(),
        sku: productSku.trim(),
        description: productDescription.trim(),
        category_id: productCategoryId || null,
        store_id: productStoreId || null,
        seller_id: selectedStore?.owner_id || null,
        price,
        sale_price: salePrice,
        stock_available: stock,
        status: productStatus,
        image_url: productImageUrl.trim(),
      }
      const result = await adminRequest<unknown>(
        productEditId ? "/api/products/" + encodeURIComponent(productEditId) : "/api/products",
        productEditId ? "PUT" : "POST",
        payload,
      )
      if (!productReceipt(result, payload, productEditId)) {
        setProductMessage("Ürün kayıt yanıtı doğrulanamadı. Tekrar kaydetmeden önce listeyi kontrol et.")
        await refetchLiveProducts()
        return
      }
      setProductMessage("Ürün yönetim API kayıt yanıtıyla doğrulandı. Müşteri vitrini ayrıca doğrulanmadı.")
      setProductDialogOpen(false)
      await Promise.all([refetchLiveProducts(), refetchLiveStores(), refetchDashboard(), refetchSalesAnalytics()])
    } catch (error) {
      setProductMessage((error instanceof Error ? error.message : "Ürün kaydı doğrulanamadı.") + " Tekrar kaydetmeden önce listeyi kontrol et.")
    } finally {
      setProductSaveBusy(false)
    }
  }

  const archiveLiveProduct = async (product: LiveProduct) => {
    if (!mayManageRecord(product)) return
    const id = product._id || product.id || ""
    if (!id || !window.confirm(`"${product.name}" ürününü arşivlemek istiyor musun? Ürün silinmez, mağazada pasifleştirilir.`)) return
    setProductMessage("")
    try {
      const result = await adminRequest<unknown>("/api/products/" + encodeURIComponent(id), "DELETE")
      setProductMessage(archiveReceipt(result) ? "Arşivleme isteği yönetim API tarafından onaylandı; ayrı vitrin doğrulaması yapılmadı." : "Arşivleme yanıtı doğrulanamadı. Tekrar işlem yapmadan önce listeyi kontrol et.")
      await refetchLiveProducts()
    } catch (error) {
      setProductMessage((error instanceof Error ? error.message : "Ürün arşivleme sonucu doğrulanamadı.") + " Tekrar denemeden önce listeyi kontrol et.")
    }
  }

  const updateLiveOrder = async (order: LiveOrder) => {
    if (!mayManageRecord(order)) return
    const id = order._id || order.id || ""
    const status = orderStatusDrafts[id] || order.status
    if (!id || status === order.status) return
    if (status === "shipped" && (!orderCarrier.trim() || !orderTracking.trim())) {
      setCommerceMessage("Kargoya verme için kargo firması ve takip numarası gerekli.")
      return
    }
    if (!window.confirm(`Sipariş ${order.orderNumber || order.order_number || id} durumunu "${status}" yap?`)) return
    setOrderSaveBusyId(id)
    setCommerceMessage("")
    try {
      const result = await adminRequest<unknown>("/api/orders/" + encodeURIComponent(id) + "/status", "PUT", {
        status,
        ...(status === "shipped" ? { carrier: orderCarrier.trim(), trackingNumber: orderTracking.trim() } : {}),
      })
      if (!orderReceipt(result, id, status)) {
        setCommerceMessage("Sipariş durum yanıtı doğrulanamadı. Tekrar işlem yapmadan önce listeyi kontrol et.")
        await refetchLiveOrders()
        return
      }
      setCommerceMessage("Sipariş durumu yönetim API yanıtıyla doğrulandı." + (status === "shipped" ? " Kargo takip kaydını ayrıca kontrol et." : ""))
      setOrderStatusDrafts((current) => { const next = { ...current }; delete next[id]; return next })
      setOrderCarrier("")
      setOrderTracking("")
      await Promise.all([refetchLiveOrders(), refetchDashboard(), refetchSalesAnalytics()])
    } catch (error) {
      setCommerceMessage((error instanceof Error ? error.message : "Sipariş sonucu doğrulanamadı.") + " Tekrar işlem yapmadan önce listeyi kontrol et.")
    } finally {
      setOrderSaveBusyId("")
    }
  }

  const confirmCashOnDeliveryPayment = async (order: LiveOrder) => {
    if (!mayManageRecord(order)) return
    const id = order._id || order.id || ""
    const paymentStatus = order.paymentStatus || order.payment_status || ""
    if (!id || order.paymentMethod !== "cash_on_delivery" || order.status !== "delivered" || paymentStatus !== "pending") return
    const orderLabel = order.orderNumber || order.order_number || id
    if (!window.confirm(`${orderLabel} siparişinin kapıda ödeme tutarını tahsil ettiğini onaylıyor musun? Bu işlem siparişin ödeme durumunu tahsil edildi olarak işaretler.`)) return
    setOrderSaveBusyId(id)
    setCommerceMessage("")
    try {
      const result = await adminRequest<unknown>("/api/orders/" + encodeURIComponent(id) + "/payment", "PUT", { status: "paid" })
      if (!orderReceipt(result, id, "paid", true)) {
        setCommerceMessage("Kapıda ödeme kayıt yanıtı doğrulanamadı. Tekrar onaylamadan önce listeyi kontrol et.")
        await refetchLiveOrders()
        return
      }
      setCommerceMessage("Kapıda ödeme tahsilat kaydı API yanıtıyla doğrulandı; bu bir banka tahsilat işlemi değildir.")
      await Promise.all([refetchLiveOrders(), refetchDashboard(), refetchSalesAnalytics()])
    } catch (error) {
      setCommerceMessage((error instanceof Error ? error.message : "Ödeme tahsilatı kayıt yanıtı doğrulanamadı.") + " Tekrar onaylamadan önce listeyi kontrol et.")
    } finally {
      setOrderSaveBusyId("")
    }
  }
  const openStoreEditor = (store: LiveStore) => {
    if (!mayManageRecord(store)) return
    const design = store.design && typeof store.design === "object" ? store.design : {}
    const profile = store.profile && typeof store.profile === "object" ? store.profile : {}
    setStoreKycDetails(profile)
    setStoreEditId(store._id || store.id || "")
    setStoreName(store.name || "")
    setStoreSlug(store.slug || "")
    setStoreStatus(store.status || "pending")
    setStoreCommission(String(store.commissionRate ?? store.commission_rate ?? 0))
    setStoreLogo(profile.logo || "")
    setStoreCover(profile.coverImage || "")
    setStoreSlogan(String(design.slogan || ""))
    setStoreBadgeText(String(design.badgeText || ""))
    setStoreBackgroundColor(String(design.backgroundColor || "#ffffff"))
    setStorePrimaryColor(String(design.primaryColor || "#4f46e5"))
    setStoreAccentColor(String(design.accentColor || "#06b6d4"))
    setStoreTextColor(String(design.textColor || "#111827"))
    setStoreMessage("")
  }

  const saveStoreSettings = async () => {
    if (!storeEditId || !storeName.trim() || !storeSlug.trim()) {
      setStoreMessage("Mağaza adı ve mağaza adresi zorunludur.")
      return
    }
    const commissionRate = Number(storeCommission)
    if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
      setStoreMessage("Komisyon oranı 0–100 arasında olmalıdır.")
      return
    }
    const colorPattern = /^#[0-9a-f]{3,8}$/i
    if (![storeBackgroundColor, storePrimaryColor, storeAccentColor, storeTextColor].every((color) => colorPattern.test(color))) {
      setStoreMessage("Renkler HEX biçiminde olmalıdır. Örnek: #4f46e5")
      return
    }
    if (!window.confirm("Mağaza durumu, komisyon ve vitrin tasarımını canlı üretim mağazasına kaydetmek istiyor musun?")) return
    setStoreSaveBusy(true)
    setStoreMessage("")
    try {
      const payload = {
        name: storeName.trim(),
        slug: storeSlug.trim().toLowerCase(),
        status: storeStatus,
        commissionRate,
        logo: storeLogo.trim(),
        coverImage: storeCover.trim(),
        design: {
          slogan: storeSlogan.trim(),
          badgeText: storeBadgeText.trim(),
          backgroundColor: storeBackgroundColor,
          primaryColor: storePrimaryColor,
          accentColor: storeAccentColor,
          textColor: storeTextColor,
        },
      }
      const result = await adminRequest<unknown>("/api/stores/" + encodeURIComponent(storeEditId), "PUT", payload)
      if (!storeReceipt(result, storeEditId, payload)) {
        setStoreMessage("Mağaza kayıt yanıtı doğrulanamadı. Tekrar kaydetmeden önce listeyi kontrol et.")
        await refetchLiveStores()
        return
      }
      setStoreMessage("Mağaza ayarı yönetim API yanıtıyla doğrulandı. Satıcı hesabı ve müşteri vitrini ayrıca doğrulanmadı.")
      await Promise.all([refetchLiveStores(), refetchDashboard()])
    } catch (error) {
      setStoreMessage((error instanceof Error ? error.message : "Mağaza ayarı sonucu doğrulanamadı.") + " Tekrar kaydetmeden önce listeyi kontrol et.")
    } finally {
      setStoreSaveBusy(false)
    }
  }

  const createSellerAccount = async () => {
    const commissionRate = Number(sellerCommissionRate)
    if (!sellerName.trim() || !sellerEmail.trim() || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(sellerEmail.trim()) ||
        !Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
      setUserMessage("Mağaza adı, geçerli satıcı e-postası ve %0-100 arasında komisyon oranı gerekli.")
      return
    }
    setSellerCreateBusy(true)
    setUserMessage("")
    setSellerTempPassword("")
    setSellerTempPasswordFor("")
    try {
      const result = await adminRequest<{ success: boolean; data: { temporaryPassword: string } }>(
        "/api/admin-v2/sellers",
        "POST",
        {
          name: sellerName.trim(),
          ownerName: sellerOwnerName.trim(),
          ownerEmail: sellerEmail.trim().toLowerCase(),
          ownerPhone: sellerPhone.trim(),
          taxNumber: sellerTaxNumber.trim(),
          description: sellerDescription.trim(),
          commissionRate,
        },
      )
      setSellerTempPassword(result.data.temporaryPassword)
      setSellerTempPasswordFor(sellerEmail.trim().toLowerCase())
      setSellerName("")
      setSellerOwnerName("")
      setSellerEmail("")
      setSellerPhone("")
      setSellerTaxNumber("")
      setSellerDescription("")
      setUserMessage("Satıcı hesabı ve bekleyen mağaza kaydı oluşturuldu. Geçici parolayı satıcıya güvenli kanaldan ilet.")
      await Promise.all([refetchLiveUsers(), refetchLiveStores(), refetchDashboard()])
    } catch (error) {
      setUserMessage(error instanceof Error ? error.message : "Satıcı hesabı oluşturulamadı.")
    } finally {
      setSellerCreateBusy(false)
    }
  }

  const updateAdminUser = async (user: LiveUser, patch: Record<string, unknown>, successMessage: string) => {
    if (!mayManageRecord(user)) return
    const id = user.id || user._id || ""
    if (!id) return
    setUserActionBusyId(id)
    setUserMessage("")
    try {
      await adminRequest("/api/admin/users/" + encodeURIComponent(id), "PUT", patch)
      setUserMessage(successMessage)
      await Promise.all([refetchLiveUsers(), refetchDashboard(), refetchLiveStores()])
    } catch (error) {
      setUserMessage(error instanceof Error ? error.message : "Kullanıcı işlemi tamamlanamadı.")
    } finally {
      setUserActionBusyId("")
    }
  }

  const createAutomation = async () => {
    if (automationName.trim().length < 2) {
      setAutomationMessage("Otomasyon adı en az 2 karakter olmalıdır.")
      return
    }
    if (automationBody.trim().length < 3) {
      setAutomationMessage("Yönetici bildirimi için mesaj gir.")
      return
    }
    setAutomationSaveBusy(true)
    setAutomationMessage("")
    try {
      await adminRequest("/api/admin-v2/automations", "POST", {
        name: automationName.trim(),
        trigger: automationTrigger,
        action: "notify_admin",
        isActive: true,
        config: {
          title: automationTitle.trim() || automationName.trim(),
          message: automationBody.trim(),
        },
      })
      setAutomationName("")
      setAutomationTitle("")
      setAutomationBody("")
      setAutomationMessage("Otomasyon ayarı kaydedildi ve etkin olarak işaretlendi; kalıcı teslimat doğrulanmadı.")
      await refetchAutomations()
    } catch (error) {
      setAutomationMessage(error instanceof Error ? error.message : "Otomasyon kaydedilemedi.")
    } finally {
      setAutomationSaveBusy(false)
    }
  }

  const toggleAutomation = async (flow: AutomationInfo) => {
    setAutomationActionBusyId(flow.id)
    setAutomationMessage("")
    try {
      await adminRequest("/api/admin-v2/automations/" + encodeURIComponent(flow.id), "PUT", {
        isActive: !flow.isActive,
      })
      await refetchAutomations()
      setAutomationMessage(flow.isActive ? "Otomasyon duraklatıldı." : "Otomasyon ayarı etkin olarak işaretlendi; kalıcı teslimat doğrulanmadı.")
    } catch (error) {
      setAutomationMessage(error instanceof Error ? error.message : "Otomasyon durumu değiştirilemedi.")
    } finally {
      setAutomationActionBusyId("")
    }
  }

  const fetchAutomationRuns = async (flow: AutomationInfo) => {
    setAutomationRunsFor(flow.id)
    setAutomationRuns([])
    setAutomationRunsError("")
    try {
      const result = await adminRequest<{ success: boolean; data: AutomationRun[] }>(
        "/api/admin-v2/automations/" + encodeURIComponent(flow.id) + "/runs",
      )
      setAutomationRuns(readAutomationRuns<AutomationRun>(result))
    } catch (error) {
      setAutomationRunsError(error instanceof Error ? error.message : "Çalışma geçmişi alınamadı.")
    }
  }

  const runAutomation = async (flow: AutomationInfo) => {
    if (!window.confirm("Bu manuel işlem deneme verisi değildir; etkin akış gerçek yönetici bildirimi oluşturabilir. Çalıştırmak istiyor musun?")) return
    setAutomationActionBusyId(flow.id)
    setAutomationMessage("")
    try {
      try {
        const result = await adminRequest<unknown>(
          "/api/admin-v2/automations/" + encodeURIComponent(flow.id) + "/run",
          "POST",
          {},
        )
        setAutomationMessage(describeManualAutomationResult(result))
      } catch (error) {
        setAutomationMessage((error instanceof Error ? error.message : "Otomasyon sonucu alınamadı.") +
          " Tekrar çalıştırmadan önce geçmişi kontrol et.")
      }
      // Never retry a possibly completed notification. Read its history
      // even if the response was an error, and keep a history failure separate.
      await fetchAutomationRuns(flow)
      await refetchAutomations()
    } finally {
      setAutomationActionBusyId("")
    }
  }

  const loadAutomationRuns = async (flow: AutomationInfo) => {
    setAutomationActionBusyId(flow.id)
    setAutomationMessage("")
    try {
      await fetchAutomationRuns(flow)
    } finally {
      setAutomationActionBusyId("")
    }
  }

  const deleteAutomation = async (flow: AutomationInfo) => {
    if (!window.confirm("\"" + flow.name + "\" otomasyonunu ve kayıtlı ayarını silmek istiyor musun?")) return
    setAutomationActionBusyId(flow.id)
    setAutomationMessage("")
    try {
      await adminRequest("/api/admin-v2/automations/" + encodeURIComponent(flow.id), "DELETE")
      if (automationRunsFor === flow.id) {
        setAutomationRuns([])
        setAutomationRunsFor("")
        setAutomationRunsError("")
      }
      await refetchAutomations()
      setAutomationMessage("Otomasyon silindi.")
    } catch (error) {
      setAutomationMessage(error instanceof Error ? error.message : "Otomasyon silinemedi.")
    } finally {
      setAutomationActionBusyId("")
    }
  }

  const saveLiveCategory = async () => {
    const name = categoryName.trim()
    if (!name) {
      setCategoryMessage("Kategori adı gerekli.")
      return
    }
    const slug = name.toLocaleLowerCase("tr")
      .replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u")
      .replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    if (!categoryEditId && !slug) {
      setCategoryMessage("Yeni kategori için geçerli bir adres oluşturacak ad gir.")
      return
    }
    setCategorySaveBusy(true)
    setCategoryMessage("")
    try {
      // A name-only edit must not reactivate a category, erase its
      // description or break existing slug-based links. v82 uses sparse PUT.
      const result = await adminRequest<{ data?: LiveCategory; success?: boolean }>(
        categoryEditId ? "/api/categories/" + encodeURIComponent(categoryEditId) : "/api/categories",
        categoryEditId ? "PUT" : "POST",
        categoryEditId ? { name } : { name, slug, is_active: true, description: "" },
      )
      const saved = result?.data
      const savedId = saved?._id || saved?.id || ""
      if (result?.success === false || !saved || typeof savedId !== "string" || !savedId ||
        (categoryEditId && savedId !== categoryEditId) || saved.name !== name ||
        typeof saved.isActive !== "boolean" || typeof saved.description !== "string" ||
        (typeof saved.slug !== "string" && saved.slug !== null) ||
        (!categoryEditId && (saved.slug !== slug || saved.isActive !== true))) {
        setCategoryMessage("Kategori kayıt yanıtı doğrulanamadı. Tekrar kaydetmeden önce listeyi kontrol et.")
        await refetchLiveCategories()
        return
      }
      // v82 has a category list/search GET, not an individual GET. Verify
      // the exact returned identifier, not a same-named pre-existing row.
      const readback = await adminRequest<{ data?: LiveCategory[]; success?: boolean }>(
        "/api/categories?limit=100&page=1&search=" + encodeURIComponent(name),
        "GET",
      )
      const matches = Array.isArray(readback?.data) ? readback.data.filter(row => (row?._id || row?.id) === savedId) : []
      const current = matches[0]
      if (readback?.success === false || matches.length !== 1 || !current || current.name !== name ||
        current.slug !== saved.slug || current.isActive !== saved.isActive || current.description !== saved.description) {
        setCategoryMessage("Kategori kayıt yanıtı alındı; yönetim API okuması doğrulanamadı. Tekrar kaydetmeden önce listeyi kontrol et.")
        await refetchLiveCategories()
        return
      }
      setCategoryName("")
      setCategoryEditId("")
      setCategoryMessage("Kategori kaydı yönetim API okumasıyla doğrulandı. Müşteri vitrini ayrıca doğrulanmadı.")
      await Promise.all([refetchLiveCategories(), refetchDashboard()])
    } catch (error) {
      setCategoryMessage("Kategori işleminin sonucu doğrulanamadı. Tekrar kaydetmeden önce listeyi kontrol et. " + (error instanceof Error ? error.message : ""))
      await refetchLiveCategories()
    } finally {
      setCategorySaveBusy(false)
    }
  }

  const archiveLiveCategory = async (category: LiveCategory) => {
    const id = category._id || category.id || ""
    if (!id || !window.confirm('"' + category.name + '" kategorisini arşivlemek istiyor musun? Ürünler silinmez.')) return
    setCategoryActionBusyId(id)
    setCategoryMessage("")
    try {
      const result = await adminRequest<unknown>("/api/categories/" + encodeURIComponent(id), "DELETE")
      if (!archiveReceipt(result)) {
        setCategoryMessage("Kategori arşivleme yanıtı doğrulanamadı. Tekrar işlem yapmadan önce listeyi kontrol et.")
        await refetchLiveCategories()
        return
      }
      if (categoryEditId === id) {
        setCategoryEditId("")
        setCategoryName("")
      }
      setCategoryMessage("Kategori arşivleme isteği yönetim API tarafından onaylandı; ayrı vitrin doğrulaması yapılmadı.")
      await Promise.all([refetchLiveCategories(), refetchDashboard()])
    } catch (error) {
      setCategoryMessage((error instanceof Error ? error.message : "Kategori arşivleme sonucu doğrulanamadı.") + " Tekrar denemeden önce listeyi kontrol et.")
    } finally {
      setCategoryActionBusyId("")
    }
  }

  const sendLiveNotification = async () => {
    const title = notificationTitle.trim()
    const message = notificationBody.trim()
    const link = notificationLink.trim()
    if (title.length < 2 || message.length < 3 || (link && (!link.startsWith("/") || link.startsWith("//")))) {
      setNotificationMessage("Başlık, mesaj ve güvenli uygulama içi bağlantıyı kontrol et.")
      return
    }
    setNotificationBusy(true)
    setNotificationMessage("")
    try {
      const result = await adminRequest<{ success?: boolean; count?: number }>("/api/notifications", "POST", { title, message, target: notificationTarget, link })
      setNotificationMessage("Bildirim " + formatNumber(result.count) + " kullanıcıya uygulama içi olarak kaydedildi.")
      setNotificationTitle("")
      setNotificationBody("")
      setNotificationLink("")
      await refetchLiveNotifications()
    } catch (error) {
      setNotificationMessage(error instanceof Error ? error.message : "Bildirim gönderilemedi.")
    } finally {
      setNotificationBusy(false)
    }
  }
  const updateLiveReturn = async (item: LiveReturn, status: string) => {
    const id = item.id || item._id || ""
    if (!id) return
    const refundReference = (refundReferences[id] || "").trim()
    if (status === "refunded" && refundReference.length < 3) {
      setReturnMessage("İade ödendi olarak işaretlenmeden önce gerçek ödeme sağlayıcısının işlem referansı gerekli.")
      return
    }
    setReturnActionBusyId(id)
    setReturnMessage("")
    try {
      await adminRequest("/api/returns/" + encodeURIComponent(id), "PUT", {
        status,
        resolutionNote: status === "refunded" ? "Gerçek ödeme sağlayıcısı iade referansı ile onaylandı." : "Yönetici tarafından iade talebi işlendi.",
        ...(status === "refunded" ? { refundTransactionId: refundReference } : {})
      })
      setReturnMessage("İade talebi güncellendi.")
      await refetchLiveReturns()
    } catch (error) {
      setReturnMessage(error instanceof Error ? error.message : "İade talebi güncellenemedi.")
    } finally {
      setReturnActionBusyId("")
    }
  }

  const updateLiveDispute = async (item: LiveDispute) => {
    const id = item.id || item._id || ""
    if (!id) return
    const status = disputeStatusDrafts[id] || item.status
    const priority = disputePriorityDrafts[id] || item.priority || "normal"
    const resolution = (disputeResolutionDrafts[id] || "").trim()
    if (["resolved_customer", "resolved_seller", "closed"].includes(status) && !resolution) {
      setDisputeMessage("Uyuşmazlığı sonuçlandırmak için çözüm notu gerekli.")
      return
    }
    setDisputeActionBusyId(id)
    setDisputeMessage("")
    try {
      await adminRequest("/api/disputes/" + encodeURIComponent(id), "PUT", { status, priority, resolution })
      setDisputeMessage("Uyuşmazlık kaydı güncellendi.")
      await refetchLiveDisputes()
    } catch (error) {
      setDisputeMessage(error instanceof Error ? error.message : "Uyuşmazlık güncellenemedi.")
    } finally {
      setDisputeActionBusyId("")
    }
  }

  const moderateLiveReview = async (review: LiveReview, status: "approved" | "hidden") => {
    if (!mayManageRecord(review)) return
    const id = review.id || review._id
    setReviewActionBusyId(id)
    setReviewMessage("")
    try {
      await adminRequest("/api/reviews/" + encodeURIComponent(id) + "/status", "PUT", { status })
      setReviewMessage(status === "approved" ? "Yorum yayınlandı." : "Yorum gizlendi.")
      await refetchLiveReviews()
    } catch (error) {
      setReviewMessage(error instanceof Error ? error.message : "Yorum durumu kaydedilemedi.")
    } finally {
      setReviewActionBusyId("")
    }
  }

  const createLiveCoupon = async () => {
    const code = couponCode.trim().toUpperCase()
    const name = couponName.trim()
    const value = couponType === "free_shipping" ? 0 : Number(couponValue)
    const minimumOrder = Number(couponMinimumOrder || 0)
    const maxRedemptions = couponMaxRedemptions.trim() ? Number(couponMaxRedemptions) : null
    if (!code || !name || !Number.isFinite(value) || value < 0 || !Number.isFinite(minimumOrder) || minimumOrder < 0 || (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions < 1))) {
      setCouponMessage("Kupon alanlarını kontrol et.")
      return
    }
    setCouponSaveBusy(true)
    setCouponMessage("")
    try {
      await adminRequest("/api/coupons", "POST", {
        code, name, description: couponDescription.trim(), discount_type: couponType, discount_value: value,
        currency: "TRY", minimum_order: minimumOrder, max_redemptions: maxRedemptions,
        per_customer_limit: 1, applies_to: "all", target_ids: [], is_active: true
      })
      setCouponCode("")
      setCouponName("")
      setCouponDescription("")
      setCouponValue("10")
      setCouponMinimumOrder("0")
      setCouponMaxRedemptions("")
      setCouponMessage("Kupon üretim veritabanına kaydedildi.")
      await refetchLiveCoupons()
    } catch (error) {
      setCouponMessage(error instanceof Error ? error.message : "Kupon oluşturulamadı.")
    } finally {
      setCouponSaveBusy(false)
    }
  }

  const disableLiveCoupon = async (coupon: LiveCoupon) => {
    const id = coupon.id || coupon._id || ""
    if (!id || !window.confirm(coupon.code + " kuponunu pasifleştirmek istiyor musun?")) return
    setCouponActionBusyId(id)
    setCouponMessage("")
    try {
      await adminRequest("/api/coupons/" + encodeURIComponent(id), "DELETE")
      setCouponMessage("Kupon pasifleştirildi.")
      await refetchLiveCoupons()
    } catch (error) {
      setCouponMessage(error instanceof Error ? error.message : "Kupon pasifleştirilemedi.")
    } finally {
      setCouponActionBusyId("")
    }
  }
  const saveLiveBanner = async () => {
    if (!bannerTitle.trim() || !bannerImage.trim()) {
      setBannerMessage("Banner başlığı ve görsel adresi gerekli.")
      return
    }
    try {
      setBannerSaveBusy(true)
      setBannerMessage("")
      const submitted = {
        title: bannerTitle.trim(),
        image_url: bannerImage.trim(),
        target_url: bannerTarget.trim(),
        placement: bannerPlacement,
      }
      const created = await adminRequest<{ success?: boolean; message?: string }>("/api/banners", "POST", {
        ...submitted,
        sort_order: (liveBanners?.data?.length || 0) + 1,
        is_active: true,
        _status: "active",
      })
      if (created?.success === false) throw new Error(created.message || "Banner kaydedilemedi.")
      const published = await verifyPublicBanner(created, submitted, () => readPublicSiteSettings(PUBLIC_BANNERS_URL))
      setBannerTitle("")
      setBannerImage("")
      setBannerTarget("")
      setBannerMessage(published ? "Banner kaydı herkese açık aktif CMS API’sinden doğrulandı; mağazada gösterimi ayrıca kontrol edilmelidir." : "Banner ekleme isteği kabul edildi; herkese açık CMS kaydı tam doğrulanamadı. Yeniden eklemeden önce listeyi yenile.")
      await refetchLiveBanners()
    } catch (error) {
      setBannerMessage(error instanceof Error ? error.message : "Banner kaydedilemedi.")
    } finally {
      setBannerSaveBusy(false)
    }
  }

  const savePopiIntegration = async () => {
    if (!popiModel.trim() || !popiBaseUrl.trim()) {
      setPopiConfigMessage("AI sağlayıcı adresi ve model adı gerekli.")
      return
    }
    if (!popiApiKey.trim() && !popiIntegration?.has_secret) {
      setPopiConfigMessage("İlk bağlantı için API anahtarını gir.")
      return
    }
    setPopiConfigBusy(true)
    setPopiConfigMessage("")
    try {
      const saved = await adminRequest("/api/admin-v2/integrations", "POST", {
        integrationKey: "popi",
        name: "Popi AI",
        category: "ai",
        provider: popiProvider,
        baseUrl: popiBaseUrl.trim(),
        model: popiModel.trim(),
        authType: "bearer",
        apiKey: popiApiKey.trim(),
        enabled: true,
        config: { healthPath: popiHealthPath.trim() || "/models" },
      })
      const message = requirePopiSave(saved)
      setPopiApiKey("")
      setPopiConfigMessage(message)
      await refetchIntegrations()
    } catch (error) {
      setPopiConfigMessage(error instanceof Error ? error.message : "Popi AI kaydedilemedi.")
    } finally {
      setPopiConfigBusy(false)
    }
  }

  const testPopiIntegration = async () => {
    setPopiConfigBusy(true)
    setPopiConfigMessage("")
    try {
      const result = await adminRequest<{ success: boolean; message?: string; models?: string[] }>(
        "/api/admin-v2/integrations/test",
        "POST",
        { integrationKey: "popi" },
      )
      setPopiConfigMessage(describePopiTest(result))
      await refetchIntegrations()
    } catch (error) {
      setPopiConfigMessage(error instanceof Error ? error.message : "Bağlantı testi başarısız.")
      await refetchIntegrations()
    } finally {
      setPopiConfigBusy(false)
    }
  }

  const sendPopiMessage = async () => {
    const message = popiChatInput.trim()
    if (!message) return
    setPopiChatBusy(true)
    setPopiChatError("")
    setPopiChatMessages((current) => [...current, { role: "user", content: message }])
    setPopiChatInput("")
    try {
      const history = [...popiChatMessages, { role: "user" as const, content: message }]
      const result = await adminRequest<{ success: boolean; content: string }>(
        "/api/admin-v2/popi/chat",
        "POST",
        { message, history },
      )
      const content = requirePopiReply(result)
      setPopiChatMessages((current) => [...current, { role: "assistant", content }])
    } catch (error) {
      setPopiChatError(error instanceof Error ? error.message : "Popi AI yanıt veremedi.")
    } finally {
      setPopiChatBusy(false)
    }
  }

  const toggleStaff = async (member: StaffMember) => {
    if (member.id === team?.data?.find((item) => item.role === "super_admin")?.id && team?.data?.length === 1) {
      setStaffActionMessage("Son süper yönetici hesabı dondurulamaz.")
      return
    }
    if (!window.confirm(`${member.name || member.email} hesabını ${member.is_active === false ? "yeniden etkinleştirmek" : "dondurmak"} istiyor musun?`)) return
    setStaffBusyId(member.id)
    setStaffActionMessage("")
    try {
      const result = await adminRequest<{ message?: string }>(
        `/api/admin-v2/staff/${encodeURIComponent(member.id)}/toggle-active`,
        "POST",
      )
      setStaffActionMessage(result.message || "Personel durumu güncellendi.")
      await refetchTeam()
    } catch (error) {
      setStaffActionMessage(error instanceof Error ? error.message : "Personel durumu güncellenemedi.")
    } finally {
      setStaffBusyId("")
    }
  }

  const { data: heroCatalog, isPending: heroCatalogLoading, isError: heroCatalogError, refetch: refetchHeroCatalog } = useQuery({
    queryKey: ["popitry-public-hero-catalog", heroProductPage],
    enabled: Boolean(adminToken && activeWorkspace === "site" && (webShowHero || webShowFeaturedProducts)),
    queryFn: () => readPublicHeroCatalog(PUBLIC_PRODUCTS_URL, heroProductPage),
    retry: false,
    staleTime: 15_000,
  })
  const heroOptions = heroCatalog?.products || []
  const { data: homeCategories, isPending: homeCategoriesLoading, isError: homeCategoriesError, refetch: refetchHomeCategories } = useQuery({
    queryKey: ["popitry-public-home-categories"],
    enabled: Boolean(adminToken && activeWorkspace === "site" && webShowCategories),
    queryFn: () => readPublicHomeCategories(PUBLIC_CATEGORIES_URL),
    retry: false,
    staleTime: 15_000,
  })
  const stats = dashboard?.stats
  const displayedProducts = visibleRecords(liveProducts?.data, "product", includeArchive)
  const displayedStores = visibleRecords(liveStores?.data, "store", includeArchive)
  const displayedUsers = visibleRecords(liveUsers?.data, "user", includeArchive)
  const displayedOrders = visibleRecords(liveOrders?.data, "order", includeArchive)
  const displayedReviews = visibleRecords(liveReviews?.data, "review", includeArchive)
  const selectedStore = selectedStoreRecord?.success === true && (selectedStoreRecord.data?._id || selectedStoreRecord.data?.id) === productStoreId ? selectedStoreRecord.data : null
  const selectableStores = Array.from(new Map([...(storePicker?.data || []), ...(liveStores?.data || []), ...(selectedStore ? [selectedStore] : [])]
    .filter(store => Boolean(store._id || store.id)).map(store => [store._id || store.id, store] as const)).values())
    .filter(store => mayManageRecord(store) && (visibleRecords([store], "store", false).length > 0 || (productEditId && (store._id || store.id) === productStoreId)))
  const selectableCategories = Array.from(new Map([...(categoryPicker?.data || []), ...(liveCategories?.data || [])]
    .filter(category => Boolean(category._id || category.id)).map(category => [category._id || category.id, category] as const)).values())
  const taskErrors: Record<string, boolean> = {
    overview: salesAnalyticsError, "site-settings": siteSettingsError || heroCatalogError || homeCategoriesError,
    theme: uiThemeError, banners: liveBannersError, products: liveProductsError, sellers: liveUsersError,
    stores: liveStoresError, marketing: liveCategoriesError, reviews: liveReviewsError || liveCouponsError,
    orders: liveOrdersError, finance: financeError, aftercare: liveReturnsError || liveDisputesError,
    security: securityError || teamError, ai: integrationsError, apps: integrationsError,
    automations: automationsError, notifications: liveNotificationsError,
  }
  const taskPending: Record<string, boolean> = {
    "site-settings": siteSettingsLoading, theme: uiThemeLoading, banners: liveBannersLoading, products: liveProductsLoading,
    sellers: liveUsersLoading, stores: liveStoresLoading, marketing: liveCategoriesLoading, reviews: liveReviewsLoading,
    orders: liveOrdersLoading, finance: financeLoading, aftercare: liveReturnsLoading || liveDisputesLoading,
    security: securityLoading || teamLoading, ai: integrationsLoading, apps: integrationsLoading,
    automations: automationsLoading, notifications: liveNotificationsLoading,
  }
  const connectionStatus = adminTaskStatus({
    connected: Boolean(adminToken), checking: dashboardLoading || mercuryHealthLoading || mercuryHealthFetching,
    globalError: dashboardError || mercuryHealthError, ready: Boolean(stats && mercuryHealth),
    localError: Boolean(taskErrors[activeTask]), localChecking: Boolean(taskPending[activeTask]),
  })


  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1180px] flex-col gap-y-4">
      <header id="popitry-workspace-top" className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="min-w-0">
          <Heading level="h1">{activeTask === "all-actions" ? "Tüm işlemler" : POPITRY_WORKSPACES.find(item => item.id === activeWorkspace)?.label || "Genel bakış"}</Heading>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ui-fg-subtle">
            <span aria-hidden="true" className={"size-2 rounded-full " + (connectionStatus.tone === "error" ? "bg-red-500" : connectionStatus.tone === "warning" ? "bg-amber-500" : connectionStatus.tone === "ready" ? "bg-emerald-500" : "bg-gray-400")} />
            <span role="status" aria-live="polite">{connectionStatus.text}</span>
            <Link to={{ hash: "#connection-details" }} className="text-ui-fg-interactive">Ayrıntı</Link>
          </div>
        </div>
        <Button size="small" variant="secondary" onClick={refreshAll} isLoading={dashboardFetching || mercuryHealthFetching}>Yenile</Button>
      </header>
      {!adminToken && location.hash && popitryWorkspaceForHash(location.hash) !== "overview" ? <Text size="small" className="text-ui-fg-subtle">Seçtiğin bölüme geçmek için önce mevcut Popitry hesabını bağla.</Text> : null}
      <WorkspacePane id="overview" active={activeWorkspace}>
      {adminToken && activeTask === "all-actions" ? <OperationDirectory /> : null}
      <div hidden={activeTask === "all-actions"} className={activeTask === "all-actions" ? "hidden" : "flex flex-col gap-y-2"}>
        <div id="overview" className="flex items-center justify-between gap-2">
          <Text size="xsmall" className="text-ui-fg-subtle">Canlı mağaza özeti · 60 sn yenileme</Text>
        </div>

        {!adminToken ? (
          <Container className="flex flex-col gap-y-3">
            <Text size="small" className="text-ui-fg-subtle">
              Canlı satış, ürün, sipariş, satıcı ve ciro sayılarını görmek için Mevcut yönetici hesabını Popitry yönetim verilerine güvenli şekilde bağla.
            </Text>
            <div>
              <Button size="small" onClick={connectPopitry} isLoading={ssoBusy}>
                Popitry yönetici hesabına bağlan
              </Button>
            </div>
          </Container>
        ) : (
          <>
            <div aria-label="Öncelikli mağaza göstergeleri" className="grid grid-cols-2 overflow-hidden rounded-xl border bg-ui-bg-base lg:grid-cols-4">
              {[{hash:"#orders",label:"Bekleyen sipariş",value:formatNumber(stats?.pendingOrders),loading:dashboardLoading,error:dashboardError},{hash:"#products",label:"Düşük stoklu kayıt",value:formatNumber(stats?.lowStockProducts),loading:dashboardLoading,error:dashboardError},{hash:"#finance",label:"Ödenmiş sipariş · 30 gün",value:formatNumber(salesAnalytics?.analytics?.paidOrderCount),loading:salesAnalyticsLoading,error:salesAnalyticsError},{hash:"#stores",label:"Mağaza kaydı",value:formatNumber(stats?.totalStores),loading:dashboardLoading,error:dashboardError}].map(({hash,label,value,loading,error},index) => <Link key={hash} to={{ hash }} className={"flex min-w-0 flex-col gap-1 p-4 hover:bg-ui-bg-subtle " + (index % 2 === 0 ? "border-r " : "") + (index < 2 ? "border-b lg:border-b-0 " : "") + (index === 1 ? "lg:border-r " : "")}>
                <Text size="small" className="text-ui-fg-subtle">{label}</Text>
                {loading ? <Skeleton className="h-7 w-16" /> : <span className="break-words text-xl font-semibold tabular-nums text-ui-fg-base">{error ? "—" : value}</span>}
                <Text size="xsmall" className="text-ui-fg-interactive">Aç ›</Text>
              </Link>)}
            </div>
            <Text size="xsmall" className="text-ui-fg-subtle">Mağaza ve stok sayıları etkin olmayan kayıtları da kapsar.</Text>
            <Container className="flex flex-col gap-2">
              <Heading level="h2">Hızlı işlemler</Heading>
              <div className="divide-y">
                {[["#web-widget-editor","Ana sayfayı düzenle"],["#products","Ürün ekle veya düzenle"],["#sellers","Satıcı başvurularını yönet"]].map(([hash,label]) => <Link key={hash} to={{ hash }} className="flex items-center justify-between py-3 text-sm font-medium hover:text-ui-fg-interactive"><span>{label}</span><span aria-hidden="true" className="text-ui-fg-muted">›</span></Link>)}
              </div>
            </Container>
            <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Tüm sayılar ve satış raporu</summary><div className="mt-3">
              <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                <StatCard label="Ürün" value={formatNumber(stats?.totalProducts)} loading={dashboardLoading} />
                <StatCard label="Sipariş" value={formatNumber(stats?.totalOrders)} loading={dashboardLoading} />
                <StatCard label="Müşteri" value={formatNumber(stats?.totalCustomers)} loading={dashboardLoading} />
                <StatCard label="Kayıtlı kullanıcı" value={formatNumber(stats?.totalUsers)} loading={dashboardLoading} />
              </div>
            <Container className="flex flex-col gap-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col gap-y-1">
                  <Heading level="h2">Son 30 gün satış analitiği</Heading>
                  <Text size="small" className="text-ui-fg-subtle">Gerçek üretim siparişlerinden hesaplanır; ziyaretçi sayısı değildir.</Text>
                </div>
                <Button size="small" variant="secondary" onClick={() => refetchSalesAnalytics()} isLoading={salesAnalyticsFetching}>Yenile</Button>
              </div>
              {salesAnalyticsError ? (
                <Text size="small" className="text-ui-fg-error">
                  {salesAnalyticsErrorValue instanceof Error ? salesAnalyticsErrorValue.message : "Satış analitiği alınamadı."}
                </Text>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <StatCard label="Yeni sipariş" value={formatNumber(salesAnalytics?.analytics.orderCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="Ödenmiş sipariş" value={formatNumber(salesAnalytics?.analytics.paidOrderCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="Yeni kullanıcı" value={formatNumber(salesAnalytics?.analytics.newUserCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="Yeni satıcı" value={formatNumber(salesAnalytics?.analytics.newSellerCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="İptal edilen" value={formatNumber(salesAnalytics?.analytics.cancelledOrderCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="Yeni müşteri" value={formatNumber(salesAnalytics?.analytics.newCustomerCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="Stok uyarısı" value={formatNumber(salesAnalytics?.analytics.lowStockProductCount)} loading={salesAnalyticsLoading} />
                  <StatCard label="Mağaza sayısı" value={formatNumber(salesAnalytics?.analytics.storeCount)} loading={salesAnalyticsLoading} />
                </div>
              )}
              {!salesAnalyticsLoading && !salesAnalyticsError ? (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(salesAnalytics?.analytics.salesByCurrency || {}).map(([currency, amount]) => (
                    <Badge key={currency} color="green">{currency}: {Number(amount).toLocaleString("tr-TR")}</Badge>
                  ))}
                  {Object.keys(salesAnalytics?.analytics.salesByCurrency || {}).length === 0 ? (
                    <Text size="small" className="text-ui-fg-subtle">Bu dönemde onaylı ödeme kaydı yok.</Text>
                  ) : null}
                </div>
              ) : null}
            </Container></div></details>
            {dashboardError ? (
              <Container className="flex flex-col gap-y-2">
                <Text size="small">{dashboardErrorValue instanceof Error ? dashboardErrorValue.message : "Dashboard verisi alınamadı."}</Text>
                <Button size="small" variant="secondary" onClick={() => refetchDashboard()} isLoading={dashboardFetching}>
                  Tekrar dene
                </Button>
              </Container>
            ) : null}

          </>
        )}
        {twoFactorToken ? (
          <Container className="flex flex-col gap-y-3">
            <Heading level="h2">İki aşamalı doğrulama</Heading>
            <Text size="small" className="text-ui-fg-subtle">Popitry yönetici hesabındaki 6 haneli doğrulama kodunu gir.</Text>
            <input
              aria-label="İki aşamalı doğrulama kodu"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              value={twoFactorCode}
              onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base focus:shadow-borders-focus h-9 max-w-[220px] rounded-md border px-3 outline-none"
              placeholder="000000"
            />
            <div className="flex gap-2">
              <Button size="small" onClick={submitTwoFactor} isLoading={ssoBusy}>Doğrula</Button>
              <Button size="small" variant="secondary" onClick={() => { setTwoFactorToken(""); setTwoFactorCode(""); }}>İptal</Button>
            </div>
          </Container>
        ) : null}
        {ssoError ? <Text size="small" className="text-ui-fg-error">{ssoError}</Text> : null}
      </div>
      </WorkspacePane>
      <WorkspacePane id="site" active={activeWorkspace}>
        <TaskNav workspace="site" active={activeTask} />
      <TaskPane id="site-settings" active={activeTask}>
      <Container className="flex flex-col gap-y-4">
        <div id="site-settings" className="flex flex-col gap-y-1">
          <Heading level="h2">Site ve uygulama kontrolü</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Ayarlar Popitry üretim API’sine yazılır ve sunucudan yeniden okunarak doğrulanır. Uygulamada görünmesi ayrıca ilgili web veya mobil istemcinin desteğine bağlıdır.
          </Text>
        </div>
        {siteSettingsLoading ? <Skeleton className="h-10 w-full" /> : null}
        {siteSettingsError ? (
          <Text size="small" className="text-ui-fg-error">
            {siteSettingsErrorValue instanceof Error ? siteSettingsErrorValue.message : "Site ayarları alınamadı."}
          </Text>
        ) : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-y-1">
            <Text size="small" weight="plus">Site adı (API metadata)</Text>
            <input value={siteName} onChange={(event) => setSiteName(event.target.value)} maxLength={120}
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          </div>
          <div className="flex flex-col gap-y-1">
            <Text size="small" weight="plus">Duyuru bandı</Text>
            <input value={announcementText} onChange={(event) => setAnnouncementText(event.target.value)} maxLength={500}
              placeholder="Müşterilere gösterilecek duyuru"
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-y-1 text-sm">Logo görseli URL
            <input type="url" value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} maxLength={500} placeholder="https://.../logo.png" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
          </label>
          <label className="flex flex-col gap-y-1 text-sm">Favicon URL
            <input type="url" value={faviconUrl} onChange={(event) => setFaviconUrl(event.target.value)} maxLength={500} placeholder="https://.../favicon.ico" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
          </label>
          <label className="flex flex-col gap-y-1 text-sm">Mobil uygulama simgesi URL (web’de uygulanmaz)
            <input type="url" value={appIconUrl} onChange={(event) => setAppIconUrl(event.target.value)} maxLength={500} placeholder="https://.../app-icon.png" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
          </label>
        </div>
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <Heading level="h3">Müşteri uygulaması üst çubuğu</Heading>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-y-1 text-sm">Üst çubuk marka adı
              <input value={headerBrandName} onChange={(event) => setHeaderBrandName(event.target.value)} maxLength={120} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
            </label>
            <label className="flex flex-col gap-y-1 text-sm">Arama alanı metni
              <input value={headerSearchPlaceholder} onChange={(event) => setHeaderSearchPlaceholder(event.target.value)} maxLength={180} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
            </label>
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={headerShowFavorites} onChange={(event) => setHeaderShowFavorites(event.target.checked)} />Favoriler</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={headerShowNotifications} onChange={(event) => setHeaderShowNotifications(event.target.checked)} />Bildirimler</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={headerShowCart} onChange={(event) => setHeaderShowCart(event.target.checked)} />Sepet</label>
          </div>
          <Text size="xsmall" className="text-ui-fg-subtle">Kaydetme işlemi müşteri uygulamasının herkese açık ayar kaynağına yazılır. Diğer gezinme sekmeleri korunur.</Text>
        </div>
        <div id="web-widget-editor" className="rounded-lg border p-3 flex flex-col gap-y-3">
          <Heading level="h3">Popitry web ve mobil ana sayfa düzenleyicisi</Heading>
          <Text size="small" className="text-ui-fg-subtle">Kaynak HTML’nin ana ekran bölümlerini aç/kapat. Ek widget’ları isteğe bağlı ekleyip sürükleyerek veya oklarla sırala. Taslak önizleme kalıcı kayıt değildir; düzeni yayınladığında yönetim ve müşteri API’lerinden yeniden okunur.</Text>
          <div className="flex flex-wrap gap-5 rounded-md border p-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={webShowHero} disabled={webLayoutBusy} onChange={(event) => { setWebShowHero(event.target.checked); setWebOrderTouched(true) }} />Ana vitrin ve kampanyalar</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={webShowFeaturedProducts} disabled={webLayoutBusy} onChange={(event) => { setWebShowFeaturedProducts(event.target.checked); setWebOrderTouched(true) }} />Öne çıkan gerçek ürünler</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={webShowCategories} disabled={webLayoutBusy} onChange={(event) => { setWebShowCategories(event.target.checked); setWebOrderTouched(true) }} />Kategori şeridi</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={webShowRecentProducts} disabled={webLayoutBusy} onChange={(event) => { setWebShowRecentProducts(event.target.checked); setWebOrderTouched(true) }} />Son görüntülenen ürünler</label>
          </div>
          <label className="rounded-md border p-3 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={useCmsHeroImageLink} disabled={webLayoutBusy || !webShowHero} onChange={event => { setUseCmsHeroImageLink(event.target.checked); setWebOrderTouched(true) }} />
            <span className="flex flex-col gap-1">
              <span className="font-medium">Vitrinde CMS kampanya görseli ve buton bağlantısını kullan (isteğe bağlı)</span>
              <span className="text-xs text-ui-fg-subtle">Kapalıyken kaynak tasarımın görseli ve buton davranışı korunur. Açıldığında aktif ana sayfa kampanyasının metnine ek olarak doğrulanmış HTTPS görseli ve desteklenen mağaza içi buton hedefi kullanılır; eksik veya desteklenmeyen içerikte mevcut ürün görseli ve buton davranışı korunur. Önizleme ardından yayınla.</span>
            </span>
          </label>
          <div className="rounded-md border p-3 flex flex-col gap-2">
            <Heading level="h3">Vitrindeki ürünleri seç</Heading>
            <Text size="xsmall" className="text-ui-fg-subtle">Yalnızca müşteri mağazasına açık, stokta olan gerçek ürünler. Otomatik seçim geçerli bir katalog ürünü kullanır; elle seçilen ürün yayından kalkarsa otomatik seçime dönülür.</Text>
            {heroCatalogLoading && (webShowHero || webShowFeaturedProducts) ? <Text size="small">Katalog yükleniyor…</Text> : null}
            {heroCatalogError ? <div className="flex items-center gap-2"><Text size="small" className="text-ui-fg-error">Katalog alınamadı.</Text><Button size="small" variant="secondary" onClick={() => refetchHeroCatalog()}>Tekrar dene</Button></div> : null}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {([["Ana vitrin ürünü", webHeroProductId, setWebHeroProductId], ["Yan vitrin ürünü", webHeroSideProductId, setWebHeroSideProductId]] as const).map(([label, value, setValue]) => (
                <label key={label} className="flex flex-col gap-1 text-sm">{label}
                  <select value={value} disabled={webLayoutBusy || !webShowHero || heroCatalogLoading || heroCatalogError} onChange={event => { setValue(event.target.value); setWebOrderTouched(true) }} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3">
                    <option value="">Otomatik (gerçek katalog)</option>
                    {value && !heroOptions.some(product => product.id === value) ? <option value={value}>Kayıtlı seçim (bu katalog sayfasında yok): {value}</option> : null}
                    {heroOptions.map(product => <option value={product.id} key={product.id}>{product.name} · {formatMoney(product.price)}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2"><Button size="small" variant="secondary" disabled={heroProductPage <= 1 || heroCatalogLoading} onClick={() => setHeroProductPage(p => p - 1)}>Önceki</Button><Text size="small">Sayfa {heroProductPage}</Text><Button size="small" variant="secondary" disabled={!heroCatalog?.hasNext || heroCatalogLoading} onClick={() => setHeroProductPage(p => p + 1)}>Sonraki</Button></div>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <OrderedMerchandisePicker label="Öne çıkan ürün sırası" values={featuredProductIds} options={heroOptions.map(product => ({ id: product.id, name: product.name + " · " + formatMoney(product.price) }))} max={MAX_FEATURED_PRODUCTS}
              busy={webLayoutBusy || !webShowFeaturedProducts} loading={heroCatalogLoading && webShowFeaturedProducts} error={heroCatalogError} retry={() => { void refetchHeroCatalog() }}
              onChange={next => { setFeaturedProductIds(next); setWebOrderTouched(true) }} />
            <OrderedMerchandisePicker label="Ana sayfa kategorilerinin sırası" values={homeCategoryIds} options={homeCategories || []} max={MAX_HOME_CATEGORIES}
              busy={webLayoutBusy || !webShowCategories} loading={homeCategoriesLoading && webShowCategories} error={homeCategoriesError} retry={() => { void refetchHomeCategories() }}
              onChange={next => { setHomeCategoryIds(next); setWebOrderTouched(true) }} />
          </div>
          <Text size="xsmall" className="text-ui-fg-subtle">{webOrderTouched ? "Yayımlanmamış düzen değişiklikleri var." : "Kayıtlı düzen gösteriliyor."} Kampanya içeriği Banner yönetiminden, ürünler gerçek katalogdan gelir.</Text>
          <Text size="small" weight="plus">İsteğe bağlı ek widget’lar</Text>
          {webWidgetOrder.length === 0 ? <Text size="xsmall" className="text-ui-fg-subtle">Kaynak tasarımda ek widget yok. Aşağıdan seçip ekleyebilirsin.</Text> : null}
          <div className="grid gap-2 lg:grid-cols-2">
            {webWidgetOrder.map((id, index) => (
              <div key={id} draggable={!webLayoutBusy} onDragStart={(event) => { dragWidget.current = id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", id) }}
                onDragOver={(event) => { if (dragWidget.current && !webLayoutBusy) { event.preventDefault(); event.dataTransfer.dropEffect = "move" } }}
                onDrop={(event) => { event.preventDefault(); const source = dragWidget.current; dragWidget.current = null; if (source && source !== id && !webLayoutBusy) { setWebWidgetOrder((current) => moveWidget(current, source, id)); setWebOrderTouched(true) } }}
                onDragEnd={() => { dragWidget.current = null }} className="flex items-center justify-between gap-2 rounded-md border p-2">
                <span className="text-sm"><span aria-hidden="true" className="mr-2 cursor-grab">☰</span>{index + 1}. {ORIGINAL_WEB_WIDGETS.find(([key]) => key === id)?.[1] || id}</span>
                <div className="flex gap-1">
                  <Button size="small" variant="secondary" aria-label={id + " yukarı taşı"} disabled={webLayoutBusy || index === 0} onClick={() => { setWebWidgetOrder((current) => moveWidget(current, id, current[index - 1])); setWebOrderTouched(true) }}>↑</Button>
                  <Button size="small" variant="secondary" aria-label={id + " aşağı taşı"} disabled={webLayoutBusy || index === webWidgetOrder.length - 1} onClick={() => { setWebWidgetOrder((current) => moveWidget(current, id, current[index + 1])); setWebOrderTouched(true) }}>↓</Button>
                  <Button size="small" variant="secondary" disabled={webLayoutBusy} onClick={() => { setWebWidgetOrder((current) => current.filter((key) => key !== id)); setWebOrderTouched(true) }}>Gizle</Button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {ORIGINAL_WEB_WIDGETS.filter(([id]) => !webWidgetOrder.includes(id)).map(([id, label]) => (
              <Button key={id} size="small" variant="secondary" disabled={webLayoutBusy} onClick={() => { setWebWidgetOrder((current) => [...current, id]); setWebOrderTouched(true) }}>+ {label}</Button>
            ))}
            <Button size="small" variant="secondary" disabled={webLayoutBusy} onClick={() => { setWebWidgetOrder([]); setWebShowHero(true); setUseCmsHeroImageLink(false); setWebShowFeaturedProducts(true); setWebShowCategories(true); setWebShowRecentProducts(true); setWebHeroProductId(""); setWebHeroSideProductId(""); setFeaturedProductIds([]); setHomeCategoryIds([]); setWebOrderTouched(true) }}>Kaynak düzenini geri getir</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="small" variant="secondary" onClick={() => { setWebPreviewConnected(false); setWebPreviewOpen((open) => !open) }}>{webPreviewOpen ? "Önizlemeyi kapat" : "Taslağı gerçek arayüzde önizle"}</Button>
            {[390, 768, 1440].map((width) => <Button key={width} size="small" variant="secondary" onClick={() => setWebPreviewWidth(width)}>{width === 390 ? "Telefon" : width === 768 ? "Tablet" : "Masaüstü"}</Button>)}
          </div>
          {webPreviewOpen ? <div className="overflow-x-auto rounded-lg border bg-ui-bg-subtle p-2">
            <Text size="xsmall" className="text-ui-fg-subtle">Önizleme yalnızca taslağı gösterir; canlı ayarları kaydetmez. {webPreviewConnected ? "Müşteri önizleme bağlantısı hazır." : "Müşteri önizlemesinden bağlantı onayı bekleniyor; henüz doğrulanmadı."}</Text>
            <iframe ref={webPreviewRef} title="Popitry güvenli taslak önizlemesi" src={CUSTOMER_STORE_URL + "?preview=mercury"}
              onLoad={sendWebPreview} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer"
              style={{ width: webPreviewWidth, height: 850, pointerEvents: "none" }} className="border bg-white" />
          </div> : null}
          <div className="rounded-md border p-3 flex flex-col gap-2">
            <Text size="small" weight="plus">Kaydet ve doğrula</Text>
            <Text size="xsmall" color="secondary">Yayınla ayarları yazar. Kaydı doğrula yalnızca yönetim ve müşteri API’lerini okur; aynı değişikliği tekrar yazmaz. Canlı mağazayı ayrı sekmede incele.</Text>
            <div className="flex flex-wrap gap-2">
              <Button size="small" onClick={saveWebLayout} isLoading={webLayoutBusy} disabled={!webOrderTouched || webLayoutBusy || siteSettingsLoading || siteSettingsError || !siteSettings?.settings || !adminToken}>
                Ana sayfa düzenini yayınla
              </Button>
              <Button size="small" variant="secondary" onClick={() => checkWebLayout(false)} disabled={webLayoutBusy || siteSettingsLoading || siteSettingsError || !siteSettings?.settings || !adminToken}>Kaydı doğrula (yazmaz)</Button>
              <Button size="small" variant="secondary" onClick={discardWebLayout} disabled={!webOrderTouched || webLayoutBusy}>Taslağı iptal et</Button>
              <a href={CUSTOMER_STORE_URL} target="_blank" rel="noopener noreferrer" className="text-ui-fg-interactive text-sm self-center">Canlı mağazayı aç ↗</a>
            </div>
            {webLayoutMessage ? <div role="status" aria-live="polite" className="rounded-md bg-ui-bg-subtle p-2 break-words"><Text size="small">{webLayoutMessage}</Text></div> : null}
          </div>
        </div>
        <div className="flex flex-col gap-y-1">
          <Text size="small" weight="plus">Site açıklaması</Text>
          <textarea value={siteDescription} onChange={(event) => setSiteDescription(event.target.value)} maxLength={4000} rows={2}
            className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2 outline-none" />
        </div>

        <details id="maintenance-settings" className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Bakım ve acil durdurma · gelişmiş</summary><div className="mt-3">
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <Heading level="h3">Bakım ve acil durdurma</Heading>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={maintenanceMode} onChange={(event) => setMaintenanceMode(event.target.checked)} className="mt-1" />
            <span className="flex flex-col gap-y-1">
              <span className="text-sm font-medium">Bakım modunu aç</span>
              <span className="text-xs text-ui-fg-subtle">Web istemcisi ayarı okuduğunda bakım ekranı gösterir. Sunucuyu veya API erişimini kapatmaz; mobil uygulama davranışı ayrıca doğrulanmalıdır.</span>
            </span>
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={appKillSwitch} onChange={(event) => setAppKillSwitch(event.target.checked)} className="mt-1" />
            <span className="flex flex-col gap-y-1">
              <span className="text-sm font-medium">Acil uygulama durdurma</span>
              <span className="text-xs text-ui-fg-subtle">Herkese açık ayar API’sinde bakım durumunu zorlar. Bu bir sunucu kapatma veya API erişim engeli değildir.</span>
            </span>
          </label>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Bakım ekranı başlığı</Text>
              <input value={maintenanceTitle} onChange={(event) => setMaintenanceTitle(event.target.value)} maxLength={500}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Bakım ekranı mesajı</Text>
              <textarea value={maintenanceMessage} onChange={(event) => setMaintenanceMessage(event.target.value)} maxLength={4000} rows={2}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2 outline-none" />
            </div>
          </div>
        </div>
        </div></details>

        <details id="mobile-splash-settings" className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Açılış ekranı · web ve mobil</summary><div className="mt-3">
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Heading level="h3">Açılış ekranı ayarları</Heading>
            <label className="flex items-center gap-2 text-sm">
              <input id="splash-enabled" type="checkbox" checked={splashEnabled} onChange={(event) => setSplashEnabled(event.target.checked)} />
              Açılış ekranını etkinleştir
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input id="splash-show-on-web" type="checkbox" checked={splashShowOnWeb !== false} onChange={(event) => setSplashShowOnWeb(event.target.checked)} /> Web açılışında göster</label>
          <Text size="small" className="text-ui-fg-subtle">Web için açılış ekranı etkin ve geçerli bir HTTPS görseli olmalıdır. Web seçeneğini kapatmak mobil uygulamanın ortak etkinlik ayarını değiştirmez. Web kaydı yönetim ve müşteri API’lerinden doğrulanır; mobil cihazdaki gösterim ayrıca doğrulanmalıdır.</Text>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Başlık</Text>
              <input value={splashTitle} onChange={(event) => setSplashTitle(event.target.value)} maxLength={200}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Üst etiket</Text>
              <input value={splashBadge} onChange={(event) => setSplashBadge(event.target.value)} maxLength={120}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Alt açıklama</Text>
              <input value={splashSubtitle} onChange={(event) => setSplashSubtitle(event.target.value)} maxLength={300}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Görsel URL'si</Text>
              <input value={splashImage} onChange={(event) => setSplashImage(event.target.value)} maxLength={2000}
                placeholder="Görsel URL'si"
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              <div className="flex flex-wrap gap-2">
                <select aria-label="Açılış görselini medya kütüphanesinden seç" value={splashImage} onChange={(event) => setSplashImage(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 min-w-0 flex-1 rounded-md border px-2 text-xs">
                  <option value="">Medya kütüphanesinden seç</option>
                  {(mediaAssets?.data || []).map((asset) => <option key={asset.id} value={asset.url}>{asset.original_name}</option>)}
                </select>
                <label className="border-ui-border-base bg-ui-bg-field text-ui-fg-base inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-xs">
                  {mediaUploadBusy ? "Yükleniyor…" : "Görsel yükle"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={mediaUploadBusy} className="hidden" onChange={(event) => { const f = event.target.files?.[0]; if (f) void uploadMediaAsset(f, setSplashImage, setSplashMediaMessage, "açılış ekranına"); event.currentTarget.value = ""; }} />
                </label>
              </div>
              {splashImage ? <img src={splashImage} alt="Açılış ekranı önizlemesi" className="h-20 w-full rounded-md border object-cover" /> : null}
              {splashMediaMessage ? <Text size="xsmall" className="text-ui-fg-subtle">{splashMediaMessage}</Text> : null}
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Arka plan rengi</Text>
              <input value={splashBackgroundColor} onChange={(event) => setSplashBackgroundColor(event.target.value)} maxLength={80}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Gradient rengi</Text>
              <input value={splashGradientColor} onChange={(event) => setSplashGradientColor(event.target.value)} maxLength={80}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Vurgu rengi</Text>
              <input value={splashAccentColor} onChange={(event) => setSplashAccentColor(event.target.value)} maxLength={80}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Gösterim süresi (saniye)</Text>
              <input type="number" min={1} max={15} value={splashDurationSeconds}
                onChange={(event) => setSplashDurationSeconds(Math.max(1, Math.min(15, Number(event.target.value) || 1)))}
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
          </div>
        </div>
        </div></details>
        <details id="logistics-settings" className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Kargo ve vergi ayarları</summary><div className="mt-3">
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <Heading level="h3">Türkiye kargo ve vergi ayarları</Heading>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-y-1 text-sm">Varsayılan KDV oranı (%)
              <input type="number" min="0" max="100" step="0.1" value={taxRateInput} onChange={(event) => setTaxRateInput(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </label>
            <label className="flex flex-col gap-y-1 text-sm">Standart kargo ücreti (TL)
              <input type="number" min="0" step="1" value={shippingPriceInput} onChange={(event) => setShippingPriceInput(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </label>
            <label className="flex flex-col gap-y-1 text-sm">Ücretsiz kargo eşiği (TL)
              <input type="number" min="0" step="1" value={freeShippingInput} onChange={(event) => setFreeShippingInput(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-y-1 text-sm">En az teslimat (gün)
                <input type="number" min="0" max="365" step="1" value={shippingMinDaysInput} onChange={(event) => setShippingMinDaysInput(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </label>
              <label className="flex flex-col gap-y-1 text-sm">En çok teslimat (gün)
                <input type="number" min="0" max="365" step="1" value={shippingMaxDaysInput} onChange={(event) => setShippingMaxDaysInput(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </label>
            </div>
          </div>
          <Text size="xsmall" className="text-ui-fg-muted">KDV oranını satışa başlamadan önce mali müşavirinle doğrula. Mevcut hesaplama altyapısında %0’ın üstünde ve %1 dahil oranlar yanlış yorumlanabilir; birim düzeltmesi doğrulanmadan bu oranları kullanma. Bu alanlar Türkiye varsayılan vergi kuralını ve standart kargoyu düzenler; özel ürün grupları için ayrı vergi kuralları gerekebilir.</Text>
          {logisticsSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{logisticsSaveMessage}</Text> : null}
          <div className="flex justify-end"><Button size="small" onClick={saveLogisticsSettings} isLoading={logisticsSaveBusy} disabled={siteSettingsLoading || !siteSettings}>Kargo ve vergi ayarlarını kaydet</Button></div>
        </div>
        </div></details>
        <details id="payment-settings" className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Ödeme yöntemleri</summary><div className="mt-3">
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Heading level="h3">Ödeme yöntemi yönetimi</Heading>
            <Badge color={codEnabled ? "green" : "grey"}>{codEnabled ? "Kapıda ödeme açık" : "Kapıda ödeme kapalı"}</Badge>
          </div>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={codEnabled} onChange={(event) => setCodEnabled(event.target.checked)} className="mt-1" />
            <span className="flex flex-col gap-y-1">
              <span className="text-sm font-medium">Kapıda ödemeyi etkinleştir</span>
              <span className="text-xs text-ui-fg-subtle">Müşteri checkout ekranında yalnızca Türkiye için görünür; kargo ve vergi ayarları da hazır olmalıdır.</span>
            </span>
          </label>
          <div className="flex flex-col gap-y-1 md:max-w-sm">
            <Text size="small" weight="plus">Kapıda ödeme azami sipariş tutarı (TL)</Text>
            <input type="number" min="0" max="100000000" step="1" value={codMaxOrderTotal} onChange={(event) => setCodMaxOrderTotal(event.target.value)} placeholder="0 = limitsiz" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <Text size="xsmall" className="text-ui-fg-muted">0 girilirse üst limit uygulanmaz. Üst limit PostgreSQL sipariş oluşturma işlemi içinde sunucu tarafında kontrol edilir.</Text>
          </div>
          <div className="rounded-md bg-ui-bg-subtle p-3 flex flex-col gap-y-1">
            <Text size="small" weight="plus">Henüz etkinleştirilmeyen yöntemler</Text>
            <Text size="xsmall" className="text-ui-fg-subtle">Kart (Stripe / iyzico / PayTR) ve Havale/EFT; sağlayıcı bağlantısı, sunucu tarafı tahsilat doğrulaması ve webhook testleri tamamlanana kadar kapalı kalır. Bu ekrandan sahte biçimde açılamaz.</Text>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="small" onClick={savePaymentControls} isLoading={paymentSaveBusy} disabled={siteSettingsLoading || !adminToken}>Ödeme ayarlarını kaydet</Button>
            {paymentSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{paymentSaveMessage}</Text> : null}
          </div>
        </div>
        </div></details>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="small" onClick={saveSiteControls} isLoading={siteSaveBusy} disabled={siteSettingsLoading || siteSettingsError || !siteSettings?.settings || !adminToken}>
            Site ayarlarını kaydet
          </Button>
          <Button size="small" variant="secondary" onClick={reloadSiteControls} disabled={siteSaveBusy}>
            Kayıtlı ayarları yeniden yükle
          </Button>
          {siteDraftConflict ? <Text size="small" className="text-ui-fg-error">Sunucudaki site ayarları değişti. Kaydedilmemiş taslak korundu; yeniden yüklemeden önce değişikliklerini not et.</Text> : null}
          {siteSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{siteSaveMessage}</Text> : null}
        </div>
      </Container>
      </TaskPane>
      <TaskPane id="theme" active={activeTask}>
      <Container id="theme" className="flex flex-col gap-y-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">Mağaza görünümü ve tema</Heading>
          <Text size="small" className="text-ui-fg-subtle">Tema verilerini gerçek API üzerinden yönet. Aşağıdaki örnek bir önizlemedir; web ve mobil uygulamada alan bazında destek farklı olabilir.</Text>
        </div>
        {uiThemeLoading ? <Skeleton className="h-10 w-full" /> : null}
        {uiThemeError ? <Text size="small" className="text-ui-fg-error">Tema ayarları okunamadı.</Text> : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-y-1 text-sm">Ana renk
            <input type="color" value={themePrimaryColor} onChange={(event) => setThemePrimaryColor(event.target.value)} className="h-10 w-full cursor-pointer rounded-md border p-1" />
          </label>
          <label className="flex flex-col gap-y-1 text-sm">İkincil renk
            <input type="color" value={themeSecondaryColor} onChange={(event) => setThemeSecondaryColor(event.target.value)} className="h-10 w-full cursor-pointer rounded-md border p-1" />
          </label>
          <label className="flex flex-col gap-y-1 text-sm">Vurgu rengi
            <input type="color" value={themeAccentColor} onChange={(event) => setThemeAccentColor(event.target.value)} className="h-10 w-full cursor-pointer rounded-md border p-1" />
          </label>
          <label className="flex flex-col gap-y-1 text-sm">Yazı tipi
            <select value={themeFontFamily} onChange={(event) => setThemeFontFamily(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3">
              <option value="Poppins">Poppins</option><option value="Inter">Inter</option><option value="Roboto">Roboto</option><option value="System">Sistem varsayılanı</option>
            </select>
          </label>
          <label className="flex flex-col gap-y-1 text-sm">Buton köşe yarıçapı (0–80)
            <input type="number" min="0" max="80" value={themeButtonRadius} onChange={(event) => setThemeButtonRadius(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
          </label>
          <label className="flex flex-col gap-y-1 text-sm">Kart köşe yarıçapı (0–80)
            <input type="number" min="0" max="80" value={themeCardRadius} onChange={(event) => setThemeCardRadius(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3" />
          </label>
        </div>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={themeDarkMode} onChange={(event) => setThemeDarkMode(event.target.checked)} />Koyu görünüm</label>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="small" onClick={saveUiTheme} isLoading={themeSaveBusy} disabled={!adminToken || !uiTheme || uiThemeError || uiThemeLoading}>Tema ayarlarını kaydet</Button>
          <Button size="small" variant="secondary" onClick={() => refetchUiTheme()}>Sunucudan yeniden yükle</Button>
          {themeSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{themeSaveMessage}</Text> : null}
        </div>
        <div className="rounded-lg border p-4" style={{ backgroundColor: themeDarkMode ? "#111827" : "#ffffff", color: themeDarkMode ? "#f9fafb" : "#111827", borderRadius: `${Math.max(0, Math.min(80, Number(themeCardRadius) || 0))}px`, fontFamily: themeFontFamily }}>
          <div className="flex flex-wrap items-center justify-between gap-3"><span className="font-semibold">Popitry görünüm önizlemesi</span><span className="text-xs" style={{ color: themeAccentColor }}>Vurgu rengi</span></div>
          <div className="mt-3 flex flex-wrap gap-2"><span className="rounded-md px-3 py-2 text-sm text-white" style={{ backgroundColor: themePrimaryColor, borderRadius: `${Math.max(0, Math.min(80, Number(themeButtonRadius) || 0))}px` }}>Ana buton</span><span className="rounded-md px-3 py-2 text-sm" style={{ backgroundColor: themeSecondaryColor, color: "white" }}>İkincil</span></div>
        </div>
      </Container>
      </TaskPane>
      <TaskPane id="banners" active={activeTask}>
      <Container id="banners" className="flex flex-col gap-y-3">
        <Heading level="h2">Ana sayfa banner yönetimi</Heading>
        <Text size="small" className="text-ui-fg-subtle">CMS; başlık, görsel, hedef bağlantısı ve yerleşimi saklar. Web ana vitrini kampanya metni ve gerçek ürünleri kullanır. CMS görseli ve buton hedefini kullanmak için ana sayfa düzenleyicisindeki isteğe bağlı ayarı aç; desteklenmeyen hedeflerde kaynak davranış korunur. Diğer yerleşimlerin web’de birebir uygulanması doğrulanmamıştır.</Text>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <input value={bannerTitle} onChange={(event) => setBannerTitle(event.target.value)} maxLength={180} placeholder="Banner başlığı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          <div className="flex flex-col gap-1">
            <input value={bannerImage} onChange={(event) => setBannerImage(event.target.value)} maxLength={2000} placeholder="Görsel HTTPS URL" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <div className="flex gap-2">
              <select aria-label="Banner görselini medya kütüphanesinden seç" value={bannerImage} onChange={(event) => setBannerImage(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 min-w-0 flex-1 rounded-md border px-2 text-xs">
                <option value="">Medya kütüphanesinden seç</option>
                {(mediaAssets?.data || []).map((asset) => <option key={asset.id} value={asset.url}>{asset.original_name}</option>)}
              </select>
              <label className="border-ui-border-base bg-ui-bg-field text-ui-fg-base inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-xs">
                {mediaUploadBusy ? "Yükleniyor…" : "Yükle"}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={mediaUploadBusy} className="hidden" onChange={(event) => { const f = event.target.files?.[0]; if (f) void uploadMediaAsset(f, setBannerImage, setBannerMessage, "banner'a"); event.currentTarget.value = ""; }} />
              </label>
            </div>
          </div>
          <input value={bannerTarget} onChange={(event) => setBannerTarget(event.target.value)} maxLength={2000} placeholder="Hedef bağlantı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select value={bannerPlacement} onChange={(event) => setBannerPlacement(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none"><option value="home">Ana sayfa</option><option value="category">Kategori</option><option value="campaign">Kampanya</option></select>
          <Button size="small" onClick={saveLiveBanner} isLoading={bannerSaveBusy}>Banner ekle</Button>
          {bannerMessage ? <Text size="small" className="text-ui-fg-subtle">{bannerMessage}</Text> : null}
        </div>
        {liveBannersLoading ? <Skeleton className="h-8 w-full" /> : liveBannersError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
          <div className="flex flex-col gap-y-2">
            {liveBanners?.data?.map((banner) => (
              <div key={banner._id || banner.id} className="flex items-center gap-3 border-b pb-2">
                {banner.image ? <img src={banner.image} alt="" className="h-10 w-16 rounded object-cover" /> : null}
                <div className="min-w-0 flex-1"><Text size="small" weight="plus">{banner.title}</Text><Text size="xsmall" className="text-ui-fg-muted">{banner.placement || "yerleşim yok"} · {banner.status || "durum bilinmiyor"}</Text></div>
              </div>
            ))}
            {!liveBanners?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Henüz banner yok.</Text> : null}
          </div>
        )}
      </Container>
      </TaskPane>
      </WorkspacePane>
      <WorkspacePane id="catalog" active={activeWorkspace}>
<details className="rounded-md border px-3 py-2"><summary className="cursor-pointer text-sm font-medium">Filtreler</summary><div className="mt-2 flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeArchive} onChange={event => setIncludeArchive(event.target.checked)} />Arşiv ve test kayıtlarını göster</label><Text size="xsmall" className="text-ui-fg-muted">Test kayıtları salt okunur.</Text></div></details>
        <TaskNav workspace="catalog" active={activeTask} />
      <TaskPane id="sellers" active={activeTask}>
      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div id="sellers" className="flex flex-col gap-y-1">
            <Heading level="h2">Kullanıcı ve satıcı hesapları</Heading>
            <Text size="small" className="text-ui-fg-subtle">Başvurular ve gerçek hesaplar.</Text>
          </div>
          <Button size="small" variant="secondary" onClick={() => refetchLiveUsers()}>Yenile</Button>
        </div>
        <details id="new-seller" className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">Yeni satıcı ve mağaza oluştur</summary><div className="mt-3 flex flex-col gap-y-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <input value={sellerName} onChange={(event) => setSellerName(event.target.value)} maxLength={120} placeholder="Mağaza adı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <input value={sellerOwnerName} onChange={(event) => setSellerOwnerName(event.target.value)} maxLength={120} placeholder="Mağaza yetkilisinin adı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <input type="email" value={sellerEmail} onChange={(event) => setSellerEmail(event.target.value)} maxLength={254} placeholder="Satıcı e-posta adresi" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <input value={sellerPhone} onChange={(event) => setSellerPhone(event.target.value)} maxLength={40} placeholder="Telefon (isteğe bağlı)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <input value={sellerTaxNumber} onChange={(event) => setSellerTaxNumber(event.target.value)} maxLength={80} placeholder="Vergi / TCKN (isteğe bağlı)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <label className="flex items-center gap-2 text-xs">Komisyon oranı (%)
              <input type="number" min="0" max="100" step="0.1" value={sellerCommissionRate} onChange={(event) => setSellerCommissionRate(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 w-24 rounded-md border px-3 outline-none" />
            </label>
            <textarea value={sellerDescription} onChange={(event) => setSellerDescription(event.target.value)} maxLength={2000} rows={2} placeholder="Mağaza açıklaması (isteğe bağlı)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border p-3 outline-none md:col-span-2" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Text size="xsmall" className="text-ui-fg-muted">Tek işlemde satıcı hesabı ve bekleyen mağaza kaydı açılır; geçici parola güvenli biçimde üretilir.</Text>
            <Button size="small" onClick={createSellerAccount} isLoading={sellerCreateBusy}>Satıcı ve mağaza oluştur</Button>
          </div>
          {sellerTempPassword ? <div className="rounded-md border p-3">
            <Text size="small" weight="plus">Tek seferlik geçici parola · {sellerTempPasswordFor}</Text>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="rounded bg-ui-bg-subtle px-2 py-1 text-sm">{sellerTempPassword}</code>
              <Button size="small" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(sellerTempPassword); }}>Parolayı kopyala</Button>
            </div>
            <Text size="xsmall" className="text-ui-fg-muted">Parola tekrar gösterilmez; satıcıya güvenli kanaldan ilet ve ilk girişte değiştirmesini iste.</Text>
          </div> : null}
        </div></details>
        <div className="flex flex-wrap gap-2">
          <input value={userSearch} onChange={(event) => setUserSearch(event.target.value)} maxLength={100} placeholder="Ad veya e-posta ara" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 min-w-[220px] flex-1 rounded-md border px-3 outline-none" />
          <select value={userRoleFilter} onChange={(event) => setUserRoleFilter(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3">
            <option value="all">Tüm hesaplar</option><option value="customer">Müşteriler</option><option value="seller">Satıcılar</option>
          </select>
        </div>
        {userMessage ? <Text size="small" className="text-ui-fg-subtle">{userMessage}</Text> : null}
        {liveUsersLoading ? <Skeleton className="h-20 w-full" /> : liveUsersError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
          <div className="flex flex-col gap-y-2">
            {displayedUsers.map((user) => {
              const id = user.id || user._id || ""
              const seller = user.role === "seller"
              const banned = user.isBanned === true || user.isActive === false || user.status === "suspended"
              return (
                <div key={id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><Text size="small" weight="plus">{user.name || "İsimsiz kullanıcı"}</Text>{user.isDemo ? <Badge color="orange">Test · salt okunur</Badge> : null}</div>
                    <Text size="xsmall" className="text-ui-fg-muted">{user.email} · {seller ? "Satıcı" : user.role === "customer" ? "Müşteri" : user.role} · {formatDate(user.createdAt)}</Text>
                    <Text size="xsmall" className="text-ui-fg-muted">{seller ? "Satıcı başvurusu: " + (user.sellerStatus || "bekleniyor") : "Hesap durumu: " + (user.status || "aktif")}</Text>
                  </div>
                  {seller && user.sellerStatus !== "approved" ? <Button size="small" onClick={() => updateAdminUser(user, { sellerStatus: "approved", isActive: true, status: "active" }, "Satıcı başvurusu onaylandı.")} disabled={!mayManageRecord(user)} isLoading={userActionBusyId === id}>Onayla</Button> : null}
                  {seller && user.sellerStatus === "pending" ? <Button size="small" variant="danger" onClick={() => updateAdminUser(user, { sellerStatus: "rejected" }, "Satıcı başvurusu reddedildi.")} disabled={!mayManageRecord(user)} isLoading={userActionBusyId === id}>Reddet</Button> : null}
                  <Badge color={banned ? "red" : "green"}>{banned ? "Askıda / kapalı" : "Aktif"}</Badge>
                  {(seller || user.role === "customer") ? <Button size="small" variant={banned ? "secondary" : "danger"} onClick={() => updateAdminUser(user, banned ? { isBanned: false, isActive: true, status: "active" } : { isBanned: true, isActive: false, status: "banned" }, banned ? "Hesap yeniden etkinleştirildi." : "Hesap güvenlik amacıyla kapatıldı.")} disabled={!mayManageRecord(user)} isLoading={userActionBusyId === id}>{banned ? "Hesabı aç" : "Askıya al"}</Button> : null}
                </div>
              )
            })}
            {!displayedUsers.length ? <Text size="small" className="text-ui-fg-subtle">Bu filtrede kullanıcı kaydı bulunmuyor.</Text> : null}
            <Text size="xsmall" className="text-ui-fg-muted">{displayedUsers.length} görünen · API toplamı: {liveUsers?.total ?? "—"} · ilk 50 kayıt içinden</Text>
          </div>
        )}
      </Container>
      </TaskPane>
      <TaskPane id="stores" active={activeTask}>
      <Container id="stores" className="flex flex-col gap-y-3">
        <Heading level="h2">Satıcı mağazaları ve vitrin tasarımı</Heading>
        <Text size="small" className="text-ui-fg-subtle">Mağaza durumu, komisyon oranı, logo/kapak ve vitrin renkleri gerçek mağaza kaydına yazılır. Satıcı durumu da API tarafından eşitlenir.</Text>
        {liveStoresLoading ? <Skeleton className="h-8 w-full" /> : liveStoresError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
          <div className="flex flex-col gap-y-2">
            {displayedStores.map((store) => (
              <div key={store._id || store.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Text size="small" weight="plus">{store.name}</Text>{store.isDemo ? <Badge color="orange">Test · salt okunur</Badge> : null}</div>
                  <Text size="xsmall" className="text-ui-fg-muted">{store.slug || "adres yok"} · {store.status || "durum yok"} · Komisyon %{Number(store.commissionRate ?? store.commission_rate ?? 0)}</Text>
                </div>
                <Button size="small" variant="secondary" disabled={!mayManageRecord(store)} onClick={() => openStoreEditor(store)}>Mağazayı yönet</Button>
              </div>
            ))}
            {!displayedStores.length ? <Text size="small" className="text-ui-fg-subtle">Bu görünümde mağaza kaydı bulunmuyor.</Text> : null}
            <Text size="xsmall" className="text-ui-fg-muted">{displayedStores.length} bu sayfada görünen kayıt · filtreler bu sayfaya uygulanır</Text>
            <EntityPagination label="Mağaza" value={liveStores} page={liveStorePage} limit={100} onPage={setLiveStorePage} loading={liveStoresLoading} />
          </div>
        )}
        {storeEditId ? (
          <div className="rounded-lg border p-3 flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">Mağaza ayarları</Heading>
              <Button size="small" variant="secondary" onClick={() => setStoreEditId("")}>Kapat</Button>
            </div>
            <div className="rounded-md border p-3 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Heading level="h3">Satıcı başvuru ve KYC bilgileri</Heading>
                <Badge color={String(storeKycDetails.kycStatus || "pending") === "approved" ? "green" : "grey"}>{String(storeKycDetails.kycStatus || "pending")}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                <div><Text size="xsmall" className="text-ui-fg-muted">Yetkili</Text><Text size="small">{String(storeKycDetails.ownerName || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">E-posta</Text><Text size="small">{String(storeKycDetails.ownerEmail || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">Telefon</Text><Text size="small">{String(storeKycDetails.ownerPhone || storeKycDetails.phone || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">Şirket</Text><Text size="small">{String(storeKycDetails.companyName || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">Vergi numarası</Text><Text size="small">{String(storeKycDetails.taxNumber || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">Vergi dairesi</Text><Text size="small">{String(storeKycDetails.taxOffice || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">IBAN</Text><Text size="small">{String(storeKycDetails.iban || "—")}</Text></div>
                <div><Text size="xsmall" className="text-ui-fg-muted">Kategori</Text><Text size="small">{String(storeKycDetails.category || "—")}</Text></div>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Mağaza adı</Text><input value={storeName} onChange={(e) => setStoreName(e.target.value)} maxLength={140} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" /></div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Mağaza URL slug</Text><input value={storeSlug} onChange={(e) => setStoreSlug(e.target.value)} maxLength={80} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" /></div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Satıcı / mağaza durumu</Text>
                <select value={storeStatus} onChange={(e) => setStoreStatus(e.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                  <option value="pending">İncelemede</option><option value="approved">Onaylandı</option><option value="active">Aktif</option><option value="rejected">Reddedildi</option><option value="suspended">Askıya alındı</option><option value="inactive">Pasif</option>
                </select>
              </div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Komisyon (%)</Text><input type="number" min="0" max="100" step="0.1" value={storeCommission} onChange={(e) => setStoreCommission(e.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" /></div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Mağaza logosu</Text>
                <input value={storeLogo} onChange={(e) => setStoreLogo(e.target.value)} maxLength={4000} placeholder="Logo URL'si" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
                <select aria-label="Mağaza logosunu medya kütüphanesinden seç" value={storeLogo} onChange={(e) => setStoreLogo(e.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-2 text-xs">
                  <option value="">Medya kütüphanesinden logo seç</option>
                  {(mediaAssets?.data || []).map((asset) => <option key={asset.id} value={asset.url}>{asset.original_name}</option>)}
                </select>
                <label className="border-ui-border-base bg-ui-bg-field text-ui-fg-base inline-flex h-8 cursor-pointer items-center self-start rounded-md border px-3 text-xs">
                  Logo yükle
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={mediaUploadBusy} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMediaAsset(f, setStoreLogo, setStoreMediaMessage, "mağaza logosuna"); e.currentTarget.value = ""; }} />
                </label>
                {storeLogo ? <img src={storeLogo} alt="Mağaza logosu önizlemesi" className="h-16 w-16 rounded-md border object-contain" /> : null}
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Mağaza kapak görseli</Text>
                <input value={storeCover} onChange={(e) => setStoreCover(e.target.value)} maxLength={4000} placeholder="Kapak görseli URL'si" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
                <select aria-label="Mağaza kapak görselini medya kütüphanesinden seç" value={storeCover} onChange={(e) => setStoreCover(e.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-2 text-xs">
                  <option value="">Medya kütüphanesinden kapak seç</option>
                  {(mediaAssets?.data || []).map((asset) => <option key={asset.id} value={asset.url}>{asset.original_name}</option>)}
                </select>
                <label className="border-ui-border-base bg-ui-bg-field text-ui-fg-base inline-flex h-8 cursor-pointer items-center self-start rounded-md border px-3 text-xs">
                  Kapak yükle
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={mediaUploadBusy} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadMediaAsset(f, setStoreCover, setStoreMediaMessage, "mağaza kapağına"); e.currentTarget.value = ""; }} />
                </label>
                {storeCover ? <img src={storeCover} alt="Mağaza kapağı önizlemesi" className="h-20 w-full rounded-md border object-cover" /> : null}
              </div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Slogan</Text><input value={storeSlogan} onChange={(e) => setStoreSlogan(e.target.value)} maxLength={180} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" /></div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Rozet yazısı</Text><input value={storeBadgeText} onChange={(e) => setStoreBadgeText(e.target.value)} maxLength={100} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" /></div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Arka plan rengi</Text><input type="color" value={storeBackgroundColor} onChange={(e) => setStoreBackgroundColor(e.target.value)} className="h-9 w-full" /></div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Ana renk</Text><input type="color" value={storePrimaryColor} onChange={(e) => setStorePrimaryColor(e.target.value)} className="h-9 w-full" /></div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Vurgu rengi</Text><input type="color" value={storeAccentColor} onChange={(e) => setStoreAccentColor(e.target.value)} className="h-9 w-full" /></div>
              <div className="flex flex-col gap-y-1"><Text size="small" weight="plus">Metin rengi</Text><input type="color" value={storeTextColor} onChange={(e) => setStoreTextColor(e.target.value)} className="h-9 w-full" /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="small" onClick={saveStoreSettings} isLoading={storeSaveBusy}>Mağaza ayarlarını kaydet</Button>
              {storeMessage ? <Text size="small" className="text-ui-fg-subtle">{storeMessage}</Text> : null}
              {storeMediaMessage ? <Text size="xsmall" className="text-ui-fg-subtle">{storeMediaMessage}</Text> : null}
            </div>
          </div>
        ) : null}
      </Container>
      </TaskPane>
      <TaskPane id="products" active={activeTask}>
      <div className="flex flex-col gap-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div id="products" className="flex flex-col gap-y-1">
            <Heading level="h2">Canlı ürün kataloğu</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Ürün, fiyat ve stok bilgileri canlı katalogdan gelir.
            </Text>
          </div>
          <Button size="small" onClick={() => openProductForm()}>Yeni ürün ekle</Button>
        </div>
        {liveProductsLoading ? <Skeleton className="h-20 w-full" /> : liveProductsError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
          <div className="flex flex-col gap-y-2">
            {displayedProducts.map((product) => (
              <div key={product._id || product.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                {product.image || product.imageUrl ? (
                  <img src={product.imageUrl || product.image} alt="" className="h-12 w-12 rounded-md object-cover" />
                ) : <div className="h-12 w-12 rounded-md bg-ui-bg-subtle flex items-center justify-center"><Text size="xsmall">Görsel yok</Text></div>}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Text size="small" weight="plus">{product.name}</Text>{product.isDemo ? <Badge color="orange">Test · salt okunur</Badge> : null}</div>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {product.sku || "SKU yok"} · Stok {Number(product.stock ?? product.stock_available ?? 0)} · {formatMoney(Number(product.salePrice ?? product.sale_price ?? product.price))}
                  </Text>
                  <Text size="xsmall" className="text-ui-fg-muted">{product.status || "Durum belirtilmemiş"}</Text>
                </div>
                <Button size="small" variant="secondary" disabled={!mayManageRecord(product)} onClick={() => openProductForm(product)}>Düzenle</Button>
                <Button size="small" variant="danger" disabled={!mayManageRecord(product)} onClick={() => archiveLiveProduct(product)}>Arşivle</Button>
              </div>
            ))}
            {!displayedProducts.length ? <Text size="small" className="text-ui-fg-subtle">Ürün kaydı bulunamadı.</Text> : null}
            <Text size="xsmall" className="text-ui-fg-muted">{displayedProducts.length} bu sayfada görünen kayıt · filtreler bu sayfaya uygulanır</Text>
            <EntityPagination label="Ürün" value={liveProducts} page={liveProductPage} limit={50} onPage={setLiveProductPage} loading={liveProductsLoading} />
          </div>
        )}
        {!productDialogOpen && productMessage ? <Text size="small" className="text-ui-fg-subtle">{productMessage}</Text> : null}
        {productDialogOpen ? (
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between">
              <Heading level="h2">{productEditId ? "Ürünü düzenle" : "Yeni Popitry ürünü"}</Heading>
              <Button size="small" variant="secondary" onClick={() => setProductDialogOpen(false)}>Kapat</Button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Ürün adı</Text>
                <input value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={180} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">SKU</Text>
                <input value={productSku} onChange={(event) => setProductSku(event.target.value)} maxLength={80} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Fiyat (TRY)</Text>
                <input type="number" min="0" step="0.01" value={productPrice} onChange={(event) => setProductPrice(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">İndirimli fiyat (isteğe bağlı)</Text>
                <input type="number" min="0" step="0.01" value={productSalePrice} onChange={(event) => setProductSalePrice(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Stok</Text>
                <input type="number" min="0" step="1" value={productStock} onChange={(event) => setProductStock(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Durum</Text>
                <select value={productStatus} onChange={(event) => setProductStatus(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                  <option value="active">Aktif</option><option value="draft">Taslak</option><option value="inactive">Pasif</option>
                </select>
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Kategori</Text>
                <select value={productCategoryId} onChange={(event) => setProductCategoryId(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                  <option value="">Kategori seçme</option>
                  {productCategoryId && !selectableCategories.some(category => (category._id || category.id) === productCategoryId) ? <option value={productCategoryId}>Mevcut kategori (liste dışında)</option> : null}
                  {selectableCategories.map((category) => <option key={category._id || category.id} value={category._id || category.id}>{category.name}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Mağaza / satıcı</Text>
                <select value={productStoreId} onChange={(event) => setProductStoreId(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                  <option value="">Mağaza seç</option>
                  {productStoreId && !selectableStores.some(store => (store._id || store.id) === productStoreId) ? <option value={productStoreId}>Mevcut mağaza (doğrulama bekleniyor)</option> : null}
                  {selectableStores.map((store) => <option key={store._id || store.id} value={store._id || store.id}>{store.name} · {store.status || "durum yok"}</option>)}
                </select>
                {liveStoresLoading || (liveStorePage !== 1 && storePickerLoading) || (productStoreId && selectedStoreLoading) ? <Text size="xsmall" className="text-ui-fg-muted">Mağazalar yükleniyor…</Text> : null}
              </div>
              <div className="flex flex-col gap-y-1 md:col-span-2">
                <Text size="small" weight="plus">Ürün açıklaması</Text>
                <textarea rows={3} value={productDescription} onChange={(event) => setProductDescription(event.target.value)} maxLength={4000} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2 outline-none" />
              </div>
              <div className="flex flex-col gap-y-1 md:col-span-2">
                <Text size="small" weight="plus">Ürün görseli</Text>
                {productImageUrl ? <img src={productImageUrl} alt="Seçili ürün görseli" className="h-28 w-28 rounded-lg border object-cover" /> : null}
                <input value={productImageUrl} onChange={(event) => setProductImageUrl(event.target.value)} maxLength={2000} placeholder="Görsel URL'si (isteğe bağlı)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
                <div className="flex flex-wrap gap-2">
                  <Button size="small" type="button" variant="secondary" onClick={() => { setMediaPickerOpen((open) => !open); setMediaMessage(""); }}>
                    {mediaPickerOpen ? "Kütüphaneyi kapat" : "Medya kütüphanesinden seç"}
                  </Button>
                  <label className="border-ui-border-base bg-ui-bg-field text-ui-fg-base inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-sm">
                    {mediaUploadBusy ? "Yükleniyor…" : "Yeni görsel yükle"}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={mediaUploadBusy} className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadProductMedia(file); event.currentTarget.value = ""; }} />
                  </label>
                </div>
                {mediaMessage ? <Text size="xsmall" className="text-ui-fg-subtle">{mediaMessage}</Text> : null}
                {mediaPickerOpen ? (
                  <div className="border-ui-border-base grid max-h-64 grid-cols-2 gap-2 overflow-y-auto rounded-lg border p-2 sm:grid-cols-4">
                    {mediaAssetsLoading ? <Text size="small">Medya kütüphanesi yükleniyor…</Text>
                      : mediaAssetsError ? <Text size="small" className="text-ui-fg-error">Medya kayıtları alınamadı.</Text> : mediaAssets?.data?.length ? mediaAssets.data.map((asset) => (
                        <button key={asset.id} type="button" onClick={() => { setProductImageUrl(asset.url); setMediaMessage(asset.original_name + " seçildi."); setMediaPickerOpen(false); }} className="border-ui-border-base hover:bg-ui-bg-subtle flex min-w-0 flex-col gap-1 rounded-md border p-1 text-left">
                          <img src={asset.url} alt={asset.original_name} className="h-20 w-full rounded object-cover" />
                          <span className="truncate text-xs">{asset.original_name}</span>
                        </button>
                      )) : <Text size="small" className="text-ui-fg-subtle">Kütüphane henüz boş. “Yeni görsel yükle” ile ilk görseli ekleyebilirsin.</Text>}
                  </div>
                ) : null}
              </div>
            </div>
            {productMessage ? <Text size="small" className="text-ui-fg-error">{productMessage}</Text> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="small" onClick={saveLiveProduct} isLoading={productSaveBusy}>Canlı kataloğa kaydet</Button>
              <Button size="small" variant="secondary" onClick={() => setProductDialogOpen(false)}>Vazgeç</Button>
            </div>
          </Container>
        ) : null}
      </div>
      </TaskPane>
      <TaskPane id="marketing" active={activeTask}>
      <Container id="marketing" className="flex flex-col gap-y-3">
        <Heading level="h2">Kategori yönetimi</Heading>
        <Text size="small" className="text-ui-fg-subtle">Kategori listesi canlı üretim tablosundan gelir; yeni kategoriler müşteri kataloğuna kaydedilir.</Text>
        <div className="flex flex-wrap gap-2">
          <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={120} placeholder={categoryEditId ? "Kategori adını düzenle" : "Yeni kategori adı"} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 min-w-[240px] rounded-md border px-3 outline-none" />
          <Button size="small" onClick={saveLiveCategory} isLoading={categorySaveBusy}>{categoryEditId ? "Değişiklikleri kaydet" : "Kategori ekle"}</Button>
          {categoryEditId ? <Button size="small" variant="secondary" onClick={() => { setCategoryEditId(""); setCategoryName(""); }}>Vazgeç</Button> : null}
        </div>
        {categoryMessage ? <Text size="small" className="text-ui-fg-subtle">{categoryMessage}</Text> : null}
        {liveCategoriesLoading ? <Skeleton className="h-8 w-full" /> : liveCategoriesError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
          <div className="flex flex-col gap-y-2">
            {liveCategories?.data?.map((category) => {
              const id = category._id || category.id || ""
              return (
                <div key={id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                  <div className="min-w-0 flex-1"><Text size="small" weight="plus">{category.name}</Text><Text size="xsmall" className="text-ui-fg-muted">{category.slug || id}</Text></div>
                  <Badge color={category.isActive === false ? "grey" : "green"}>{category.isActive === false ? "Pasif" : "Aktif"}</Badge>
                  <Button size="small" variant="secondary" onClick={() => { setCategoryEditId(id); setCategoryName(category.name); }}>Düzenle</Button>
                  <Button size="small" variant="danger" disabled={categoryActionBusyId === id} onClick={() => archiveLiveCategory(category)} isLoading={categoryActionBusyId === id}>Arşivle</Button>
                </div>
              )
            })}
            <EntityPagination label="Kategori" value={liveCategories} page={liveCategoryPage} limit={100} onPage={setLiveCategoryPage} loading={liveCategoriesLoading} />
          </div>
        )}
      </Container>
      </TaskPane>
      <TaskPane id="reviews" active={activeTask}>
      <Container id="reviews" className="flex flex-col gap-y-3">
        <Heading level="h2">Yorum moderasyonu ve kuponlar</Heading>
        <Text size="small" className="text-ui-fg-subtle">Yorumları yayınla veya gizle; indirim kuponlarını gerçek üretim tablosunda oluştur ve gerektiğinde pasifleştir.</Text>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">Ürün yorumları</Heading>
              <Badge color="grey">{displayedReviews.length} görünen · API toplamı: {liveReviews?.total ?? "—"}</Badge>
            </div>
            {reviewMessage ? <Text size="small" className="text-ui-fg-subtle">{reviewMessage}</Text> : null}
            {liveReviewsLoading ? <Skeleton className="h-10 w-full" /> : liveReviewsError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
              <div className="flex flex-col gap-y-2">
                {displayedReviews.map((review) => {
                  const id = review.id || review._id
                  const approved = ["approved", "published", "active"].includes(String(review.status || "").toLowerCase())
                  return (
                    <div key={id} className="flex flex-col gap-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2"><Text size="small" weight="plus">{review.title || review.productName || review.product_id || "Ürün yorumu"}</Text>{review.isDemo ? <Badge color="orange">Test · salt okunur</Badge> : null}</div>
                        <Badge color={approved ? "green" : "grey"}>{review.status || "bekliyor"}</Badge>
                      </div>
                      <Text size="small">{review.comment || "Yorum metni yok."}</Text>
                      <Text size="xsmall" className="text-ui-fg-muted">{review.user_name || "Müşteri"} · {review.rating ? review.rating + "/5" : "Puan yok"} · {formatDate(review.createdAt || review.created_at)}</Text>
                      <div className="flex flex-wrap gap-2">
                        <Button size="small" variant="secondary" disabled={!mayManageRecord(review) || approved || reviewActionBusyId === id} isLoading={reviewActionBusyId === id} onClick={() => moderateLiveReview(review, "approved")}>Yayınla</Button>
                        <Button size="small" variant="danger" disabled={!mayManageRecord(review) || !approved || reviewActionBusyId === id} onClick={() => moderateLiveReview(review, "hidden")}>Gizle</Button>
                      </div>
                    </div>
                  )
                })}
                {!displayedReviews.length ? <Text size="small" className="text-ui-fg-subtle">Henüz yorum kaydı yok.</Text> : null}
              </div>
            )}
          </Container>
          <Container className="flex flex-col gap-y-3">
            <Heading level="h3">Yeni indirim kuponu</Heading>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <input value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} maxLength={40} placeholder="KUPON KODU" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              <input value={couponName} onChange={(event) => setCouponName(event.target.value)} maxLength={140} placeholder="Kupon adı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              <select value={couponType} onChange={(event) => setCouponType(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                <option value="percentage">Yüzde indirim</option>
                <option value="fixed">Sabit tutar</option>
                <option value="free_shipping">Ücretsiz kargo</option>
              </select>
              <input value={couponValue} onChange={(event) => setCouponValue(event.target.value)} disabled={couponType === "free_shipping"} type="number" min="0" max={couponType === "percentage" ? "100" : undefined} placeholder="İndirim değeri" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              <input value={couponMinimumOrder} onChange={(event) => setCouponMinimumOrder(event.target.value)} type="number" min="0" placeholder="Minimum sepet (TRY)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
              <input value={couponMaxRedemptions} onChange={(event) => setCouponMaxRedemptions(event.target.value)} type="number" min="1" placeholder="Maksimum kullanım (boş = sınırsız)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <textarea value={couponDescription} onChange={(event) => setCouponDescription(event.target.value)} maxLength={1000} rows={2} placeholder="Kupon açıklaması (isteğe bağlı)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border p-3 outline-none" />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="small" onClick={createLiveCoupon} isLoading={couponSaveBusy}>Kupon oluştur</Button>
              {couponMessage ? <Text size="small" className="text-ui-fg-subtle">{couponMessage}</Text> : null}
            </div>
            <Heading level="h3">Mevcut kuponlar</Heading>
            {liveCouponsLoading ? <Skeleton className="h-10 w-full" /> : liveCouponsError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
              <div className="flex flex-col gap-y-2">
                {(liveCoupons?.data || []).map((coupon) => {
                  const id = coupon.id || coupon._id || ""
                  return (
                    <div key={id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                      <div className="min-w-0 flex-1">
                        <Text size="small" weight="plus">{coupon.code} · {coupon.name}</Text>
                        <Text size="xsmall" className="text-ui-fg-muted">{coupon.discount_type || "percentage"} · {formatNumber(coupon.discount_value)} · {formatNumber(coupon.redemption_count)} kullanım</Text>
                      </div>
                      <Badge color={coupon.is_active ? "green" : "grey"}>{coupon.is_active ? "Aktif" : "Pasif"}</Badge>
                      <Button size="small" variant="danger" disabled={!coupon.is_active || couponActionBusyId === id} isLoading={couponActionBusyId === id} onClick={() => disableLiveCoupon(coupon)}>Pasifleştir</Button>
                    </div>
                  )
                })}
                {!liveCoupons?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Henüz kupon yok.</Text> : null}
              </div>
            )}
          </Container>
        </div>
      </Container>
      </TaskPane>
      </WorkspacePane>
      <WorkspacePane id="orders" active={activeWorkspace}>
<details className="rounded-md border px-3 py-2"><summary className="cursor-pointer text-sm font-medium">Filtreler</summary><div className="mt-2 flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeArchive} onChange={event => setIncludeArchive(event.target.checked)} />Arşiv ve test kayıtlarını göster</label><Text size="xsmall" className="text-ui-fg-muted">Test kayıtları salt okunur.</Text></div></details>
        <TaskNav workspace="orders" active={activeTask} />
      <TaskPane id="orders" active={activeTask}>
      <div className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div id="orders" className="flex flex-col gap-y-1">
            <Heading level="h2">Canlı siparişler</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Kargoya vermek için taşıyıcı ve takip numarası gerekir.
            </Text>
          </div>
          <Button size="small" variant="secondary" onClick={() => refetchLiveOrders()}>Yenile</Button>
        </div>
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <div hidden={!displayedOrders.length || liveOrdersError} className={!displayedOrders.length || liveOrdersError ? "hidden" : "grid grid-cols-1 gap-2 md:grid-cols-2"}>
            <input value={orderCarrier} onChange={(event) => setOrderCarrier(event.target.value)} maxLength={120} placeholder="Kargo firması (kargoya verirken)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <input value={orderTracking} onChange={(event) => setOrderTracking(event.target.value)} maxLength={120} placeholder="Takip numarası (kargoya verirken)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          </div>
          {liveOrdersLoading ? <Skeleton className="h-20 w-full" /> : liveOrdersError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
            <div className="flex flex-col gap-y-2">
              {displayedOrders.map((order) => {
                const id = order._id || order.id || ""
                return (
                  <div key={id} className="flex flex-wrap items-center gap-3 border-b pb-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><Text size="small" weight="plus">{order.orderNumber || order.order_number || id}</Text>{order.isDemo ? <Badge color="orange">Test · salt okunur</Badge> : null}</div>
                      <Text size="xsmall" className="text-ui-fg-subtle">{order.userName || order.userEmail || "Müşteri belirtilmemiş"} · {formatMoney(Number(order.totalAmount ?? order.total))} {order.currency || "TRY"}</Text>
                      <Text size="xsmall" className="text-ui-fg-muted">Ödeme: {order.paymentStatus || order.payment_status || "bilinmiyor"} · Sipariş: {order.status}</Text>
                    </div>
                    <select disabled={!mayManageRecord(order)} value={orderStatusDrafts[id] || order.status} onChange={(event) => setOrderStatusDrafts((current) => ({ ...current, [id]: event.target.value }))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-2 outline-none">
                      <option value="pending">Bekliyor</option><option value="processing">Hazırlanıyor</option><option value="shipped">Kargoda</option><option value="delivered">Teslim edildi</option><option value="cancelled">İptal</option>
                    </select>
                    <Button size="small" variant="secondary" disabled={!mayManageRecord(order) || (orderStatusDrafts[id] || order.status) === order.status || orderSaveBusyId === id} isLoading={orderSaveBusyId === id} onClick={() => updateLiveOrder(order)}>Durumu kaydet</Button>
                    {order.paymentMethod === "cash_on_delivery" && order.status === "delivered" && (order.paymentStatus || order.payment_status) === "pending" ? (
                      <Button size="small" variant="secondary" disabled={!mayManageRecord(order) || orderSaveBusyId === id} isLoading={orderSaveBusyId === id} onClick={() => confirmCashOnDeliveryPayment(order)}>Ödeme tahsil edildi</Button>
                    ) : null}
                  </div>
                )
              })}
              {!displayedOrders.length ? <Text size="small" className="text-ui-fg-subtle">Henüz sipariş kaydı bulunmuyor.</Text> : null}
              <Text size="xsmall" className="text-ui-fg-muted">{displayedOrders.length} bu sayfada görünen kayıt · filtreler bu sayfaya uygulanır</Text>
            <EntityPagination label="Sipariş" value={liveOrders} page={liveOrderPage} limit={12} onPage={setLiveOrderPage} loading={liveOrdersLoading} />
            </div>
          )}
          {commerceMessage ? <Text size="small" className="text-ui-fg-subtle">{commerceMessage}</Text> : null}
        </div>
      </div>
      </TaskPane>
      <TaskPane id="aftercare" active={activeTask}>
      <Container id="aftercare" className="flex flex-col gap-y-3">
        <Heading level="h2">İade ve uyuşmazlık yönetimi</Heading>
        <Text size="small" className="text-ui-fg-subtle">İade akışını durum geçişleriyle yönet. Gerçek ödeme sağlayıcısında iade yapılmadan siparişi “iade edildi” olarak işaretleme.</Text>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">İade talepleri</Heading>
              <Badge color="grey">{formatNumber(liveReturns?.total)} kayıt</Badge>
            </div>
            {returnMessage ? <Text size="small" className="text-ui-fg-subtle">{returnMessage}</Text> : null}
            {liveReturnsLoading ? <Skeleton className="h-10 w-full" /> : liveReturnsError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
              <div className="flex flex-col gap-y-2">
                {(liveReturns?.data || []).map((item) => {
                  const id = item.id || item._id || ""
                  const actions: Array<{ status: string; label: string }> =
                    item.status === "requested" ? [{ status: "approved", label: "Onayla" }, { status: "rejected", label: "Reddet" }] :
                    item.status === "approved" ? [{ status: "item_received", label: "Ürün teslim alındı" }, { status: "rejected", label: "Reddet" }] :
                    item.status === "item_received" ? [{ status: "refunded", label: "İade ödendi" }, { status: "closed", label: "Kapat" }] :
                    ["refunded", "rejected"].includes(item.status) ? [{ status: "closed", label: "Kapat" }] : []
                  return (
                    <div key={id} className="flex flex-col gap-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Text size="small" weight="plus">Sipariş: {item.orderId || "—"}</Text>
                        <Badge color={item.status === "refunded" ? "green" : "grey"}>{item.status}</Badge>
                      </div>
                      <Text size="small">{item.reason || "İade nedeni belirtilmemiş."}</Text>
                      <Text size="xsmall" className="text-ui-fg-muted">Talep tutarı: {formatMoney(item.requestedAmount)} · {formatDate(item.requestedAt)}</Text>
                      {item.status === "item_received" ? (
                        <input value={refundReferences[id] || ""} onChange={(event) => setRefundReferences((current) => ({ ...current, [id]: event.target.value }))} maxLength={160} placeholder="Gerçek ödeme sağlayıcısı iade işlem referansı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        {actions.map((action) => (
                          <Button key={action.status} size="small" variant={action.status === "rejected" ? "danger" : "secondary"} disabled={returnActionBusyId === id} isLoading={returnActionBusyId === id} onClick={() => updateLiveReturn(item, action.status)}>{action.label}</Button>
                        ))}
                        {!actions.length ? <Text size="xsmall" className="text-ui-fg-muted">İşlem tamamlandı.</Text> : null}
                      </div>
                    </div>
                  )
                })}
                {!liveReturns?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Henüz iade talebi yok.</Text> : null}
              </div>
            )}
          </Container>
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">Uyuşmazlıklar</Heading>
              <Badge color="grey">{formatNumber(liveDisputes?.total)} kayıt</Badge>
            </div>
            {disputeMessage ? <Text size="small" className="text-ui-fg-subtle">{disputeMessage}</Text> : null}
            {liveDisputesLoading ? <Skeleton className="h-10 w-full" /> : liveDisputesError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
              <div className="flex flex-col gap-y-2">
                {(liveDisputes?.data || []).map((item) => {
                  const id = item.id || item._id || ""
                  const currentStatus = disputeStatusDrafts[id] || item.status
                  return (
                    <div key={id} className="flex flex-col gap-2 rounded-md border p-3">
                      <Text size="small" weight="plus">{item.subject || "Uyuşmazlık"} · {item.orderId || "Sipariş yok"}</Text>
                      <Text size="small">{item.description || item.category || "Açıklama yok."}</Text>
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <select value={currentStatus} onChange={(event) => setDisputeStatusDrafts((current) => ({ ...current, [id]: event.target.value }))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                          <option value="open">Açık</option>
                          <option value="under_review">İncelemede</option>
                          <option value="awaiting_customer">Müşteri bekleniyor</option>
                          <option value="awaiting_seller">Satıcı bekleniyor</option>
                          <option value="resolved_customer">Müşteri lehine çözüldü</option>
                          <option value="resolved_seller">Satıcı lehine çözüldü</option>
                          <option value="closed">Kapalı</option>
                        </select>
                        <select value={disputePriorityDrafts[id] || item.priority || "normal"} onChange={(event) => setDisputePriorityDrafts((current) => ({ ...current, [id]: event.target.value }))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                          <option value="low">Düşük öncelik</option>
                          <option value="normal">Normal</option>
                          <option value="high">Yüksek</option>
                          <option value="urgent">Acil</option>
                        </select>
                      </div>
                      {["resolved_customer", "resolved_seller", "closed"].includes(currentStatus) ? (
                        <textarea value={disputeResolutionDrafts[id] || item.resolution || ""} onChange={(event) => setDisputeResolutionDrafts((current) => ({ ...current, [id]: event.target.value }))} maxLength={4000} rows={2} placeholder="Çözüm notu (zorunlu)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border p-3 outline-none" />
                      ) : null}
                      <Button size="small" variant="secondary" disabled={disputeActionBusyId === id} isLoading={disputeActionBusyId === id} onClick={() => updateLiveDispute(item)}>Uyuşmazlığı kaydet</Button>
                    </div>
                  )
                })}
                {!liveDisputes?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Henüz uyuşmazlık kaydı yok.</Text> : null}
              </div>
            )}
          </Container>
        </div>
      </Container>
      </TaskPane>
      <TaskPane id="finance" active={activeTask}>
      <div className="flex flex-col gap-y-3">
        <div id="finance" className="flex flex-col gap-y-1">
          <Heading level="h2">Finans ve ödeme kayıtları</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Canlı üretim API'sinden gelen yönetici verileri. Ziyaretçi trafiği henüz ayrı bir ölçüm kaynağı olarak kurulmadı.
          </Text>
        </div>
        <div className="grid grid-cols-1 gap-3">
          <Container className="flex flex-col gap-y-2">
            <Heading level="h2">Finans özeti</Heading>
            {financeError ? <Text size="small" className="text-ui-fg-error">Finans verisi alınamadı.</Text> : null}
            <StatCard label="Ödenen sipariş" value={formatNumber(financeSummary?.summary.paidOrderCount)} loading={financeLoading} />
            <StatCard label="Finans kayıtları" value={formatNumber(financeSummary?.summary.financeRecordCount)} loading={financeLoading} />
            <StatCard label="Ödeme talepleri" value={formatNumber(financeSummary?.summary.payoutRequestCount)} loading={financeLoading} />
            <StatCard label="Bekleyen ödemeler" value={formatNumber(financeSummary?.summary.pendingPayoutCount)} loading={financeLoading} />
            {!financeLoading && financeSummary?.summary.orderRevenueByCurrency ? (
              <div className="flex flex-wrap gap-2">
                {Object.entries(financeSummary.summary.orderRevenueByCurrency).map(([currency, value]) => (
                  <Badge key={currency} color="green">{currency}: {Number(value).toLocaleString("tr-TR")}</Badge>
                ))}
              </div>
            ) : null}
          </Container>


        </div>
      </div>
      </TaskPane>
      </WorkspacePane>
      <WorkspacePane id="system" active={activeWorkspace}>
<span id="system" className="sr-only">Sistem ve güvenlik</span>
        <TaskNav workspace="system" active={activeTask} />
      <TaskPane id="security" active={activeTask}>
<div id="security" className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <Container className="flex flex-col gap-y-2">
            <Heading level="h2">Güvenlik merkezi</Heading>
            {securityError ? <Text size="small" className="text-ui-fg-error">Güvenlik verileri alınamadı.</Text> : null}
            <StatCard label="Aktif yönetici oturumu" value={formatNumber(securityStats?.data.activeSessions)} loading={securityLoading} />
            <StatCard label="Denetim kaydı" value={formatNumber(securityStats?.data.totalAuditLogs)} loading={securityLoading} />
            <StatCard label="Engellenen IP" value={formatNumber(securityStats?.data.blockedIpCount)} loading={securityLoading} />
            <StatCard label="Geçici engelli giriş" value={formatNumber(securityStats?.data.securityEvents)} loading={securityLoading} />
            <Text size="xsmall" className="text-ui-fg-muted">Güvenlik puanı mevcut API tarafından hesaplanmadığı için gösterilmiyor.</Text>
          </Container>

          <Container className="flex flex-col gap-y-2">
            <Heading level="h2">Yönetici ve personel</Heading>
            {teamError ? <Text size="small" className="text-ui-fg-error">Ekip listesi alınamadı.</Text> : null}
            <StatCard label="Toplam yönetici/personel" value={formatNumber(team?.pagination.total)} loading={teamLoading} />
            <StatCard label="Aktif personel" value={formatNumber(team?.data.filter((item) => item.is_active !== false && !item.is_banned).length)} loading={teamLoading} />
            <div className="flex flex-col gap-y-2">
              {team?.data.slice(0, 5).map((member) => (
                <div key={member.id} className="flex items-center justify-between gap-2 border-b pb-2">
                  <div className="flex min-w-0 flex-col">
                    <Text size="small" weight="plus">{member.name || member.email}</Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">{member.role} · {member.email}</Text>
                  </div>
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={member.id === team?.data?.find((item) => item.role === "super_admin")?.id || staffBusyId === member.id}
                    isLoading={staffBusyId === member.id}
                    onClick={() => toggleStaff(member)}
                  >
                    {member.is_active === false ? "Aç" : "Dondur"}
                  </Button>
                </div>
              ))}
            </div>
            {staffActionMessage ? <Text size="xsmall" className="text-ui-fg-subtle">{staffActionMessage}</Text> : null}
          </Container>
        </div>
<details id="connection-details" className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Gelişmiş bağlantılar ve kayıtlar</summary>      <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Bağlantı durumu">
        {mercuryHealthLoading || mercuryHealthFetching ? <Badge color="grey">Yönetim süreci kontrol ediliyor</Badge>
          : mercuryHealthError || !mercuryHealth ? <Badge color="red">Yönetim süreci doğrulanamadı</Badge>
          : <Badge color="green">Yönetim süreci yanıt verdi</Badge>}
        {!adminToken ? <Badge color="grey">Popitry hesabını bağla</Badge>
          : dashboardLoading ? <Badge color="grey">Üretim verisi okunuyor</Badge>
          : dashboardError || !stats ? <Badge color="red">Üretim verisi doğrulanamadı</Badge>
          : <Badge color="green">Üretim veri yanıtı alındı</Badge>}
      </div>
      <Container className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={includeArchive} onChange={(event) => setIncludeArchive(event.target.checked)} />
          Arşiv ve test kayıtlarını göster
        </label>
        <Text size="xsmall" className="text-ui-fg-muted">Varsayılan listede arşivlenmiş, taslak ve API tarafından test olarak işaretlenen kayıtlar gizlenir. Test kayıtları salt okunur; gerçek arşiv kayıtları yönetilebilir. Toplamlar API'nin tüm kayıtlarını kapsar.</Text>
      </Container>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-1">
        <Container className="flex flex-col gap-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-y-1">
              <Heading level="h2">Popitry yönetim süreci</Heading>
              <Text size="small" className="text-ui-fg-subtle">Render · mevcut süreç sağlık kontrolü</Text>
            </div>
            {mercuryHealthLoading ? <Badge color="grey">Kontrol ediliyor</Badge>
              : mercuryHealthError ? <Badge color="red">Bağlantı sorunu</Badge>
               : !mercuryHealth ? <Badge color="grey">Doğrulanamadı</Badge> : <Badge color="green">Süreç yanıtı alındı</Badge>}
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {mercuryHealthLoading || mercuryHealthFetching ? "Yönetim süreci kontrol ediliyor…"
              : mercuryHealthError || !mercuryHealth ? "Yönetim süreci doğrulanamadı."
              : `${mercuryHealth.service} · süreç yanıtı · ${formatDate(mercuryHealth.timestamp)}`}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">{MERCURY_LIVENESS_SCOPE}</Text>
          <Badge color="grey">Kalıcı iş altyapısı doğrulanmadı</Badge>
          <div><Button size="small" variant="secondary" onClick={() => refetchMercuryHealth()} isLoading={mercuryHealthFetching}>Tekrar kontrol et</Button></div>
        </Container>

      </div>
      {adminToken ?             <div className="flex flex-wrap gap-2">
              <Button size="small" variant="secondary" onClick={() => refetchDashboard()} isLoading={dashboardFetching}>Canlı veriyi yenile</Button>
              <Button size="small" variant="danger" onClick={closeEditorSession} isLoading={revokeBusy}>Popitry bağlantısını kapat</Button>
            </div> : null}
      </details>
      </TaskPane>
      <TaskPane id="notifications" active={activeTask}>
      <Container id="notifications" className="flex flex-col gap-y-3">
        <Heading level="h2">Uygulama içi duyurular</Heading>
        <Text size="small" className="text-ui-fg-subtle">Müşteri ve satıcılara uygulama içi bildirim oluştur. Bildirimler gerçek kullanıcı hesaplarına kaydedilir.</Text>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Container className="flex flex-col gap-y-2">
            <input value={notificationTitle} onChange={(event) => setNotificationTitle(event.target.value)} maxLength={160} placeholder="Bildirim başlığı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <textarea value={notificationBody} onChange={(event) => setNotificationBody(event.target.value)} maxLength={2000} rows={3} placeholder="Bildirim mesajı" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border p-3 outline-none" />
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <select value={notificationTarget} onChange={(event) => setNotificationTarget(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                <option value="all">Tüm müşteriler ve satıcılar</option>
                <option value="customers">Yalnızca müşteriler</option>
                <option value="sellers">Yalnızca satıcılar</option>
              </select>
              <input value={notificationLink} onChange={(event) => setNotificationLink(event.target.value)} maxLength={500} placeholder="Uygulama içi yol (isteğe bağlı)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="small" onClick={sendLiveNotification} isLoading={notificationBusy}>Bildirimi kaydet ve gönder</Button>
              {notificationMessage ? <Text size="small" className="text-ui-fg-subtle">{notificationMessage}</Text> : null}
            </div>
          </Container>
          <Container className="flex flex-col gap-y-2">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">Son bildirimler</Heading>
              <Badge color="grey">{formatNumber(liveNotifications?.total)} kayıt</Badge>
            </div>
            {liveNotificationsLoading ? <Skeleton className="h-10 w-full" /> : liveNotificationsError ? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.</Text> : (
              <div className="flex flex-col gap-y-2">
                {(liveNotifications?.data || []).slice(0, 8).map((item) => (
                  <div key={item.id || item._id} className="rounded-md border p-2">
                    <Text size="small" weight="plus">{item.title}</Text>
                    <Text size="small">{item.message}</Text>
                    <Text size="xsmall" className="text-ui-fg-muted">{item.target || item.type || "Bildirim"} · {formatDate(item.createdAt)}</Text>
                  </div>
                ))}
                {!liveNotifications?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Henüz bildirim kaydı yok.</Text> : null}
              </div>
            )}
          </Container>
        </div>
      </Container>
      </TaskPane>
      <TaskPane id="ai" active={activeTask}>
      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div id="ai" className="flex flex-col gap-y-1">
            <Heading level="h2">Popi AI ve API entegrasyonları</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              AI sağlayıcı anahtarı tarayıcıda tutulmaz; mevcut entegrasyon API'si üzerinden şifreli olarak kaydedilir.
            </Text>
          </div>
          {integrationsLoading ? <Badge color="grey">Yükleniyor</Badge>
            : integrationsError ? <Badge color="red">Entegrasyon API hatası</Badge>
            : <Badge color={popiReadiness.color}>{popiReadiness.label}</Badge>}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-y-1">
            <Text size="small" weight="plus">Sağlayıcı türü</Text>
            <select value={popiProvider} onChange={(event) => setPopiProvider(event.target.value)}
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
              <option value="openai-compatible">OpenAI uyumlu Chat Completions API</option>
              <option value="cloudflare-workers-ai">Cloudflare Workers AI</option>
            </select>
          </div>
          <div className="flex flex-col gap-y-1">
            <Text size="small" weight="plus">Model adı</Text>
            <input value={popiModel} onChange={(event) => setPopiModel(event.target.value)} maxLength={160}
              placeholder="Sağlayıcının model kimliği"
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          </div>
          <div className="flex flex-col gap-y-1 md:col-span-2">
            <Text size="small" weight="plus">API temel adresi (HTTPS)</Text>
            <input value={popiBaseUrl} onChange={(event) => setPopiBaseUrl(event.target.value)} maxLength={500}
              placeholder="https://api.openai.com/v1"
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          </div>
          <div className="flex flex-col gap-y-1">
            <Text size="small" weight="plus">API anahtarı</Text>
            <input type="password" autoComplete="new-password" value={popiApiKey} onChange={(event) => setPopiApiKey(event.target.value)} maxLength={4096}
              placeholder={popiIntegration?.has_secret ? "Kayıtlı anahtarı değiştirmek için yeni anahtar gir" : "API anahtarını gir"}
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            <Text size="xsmall" className="text-ui-fg-muted">{popiIntegration?.has_secret ? "Mevcut anahtar tekrar gösterilmez." : "Anahtar yalnızca HTTPS üzerinden sunucuya gönderilir."}</Text>
          </div>
          <div className="flex flex-col gap-y-1">
            <Text size="small" weight="plus">Bağlantı test yolu</Text>
            <input value={popiHealthPath} onChange={(event) => setPopiHealthPath(event.target.value)} maxLength={300}
              placeholder="/models"
              className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="small" onClick={savePopiIntegration} isLoading={popiConfigBusy}>Popi AI'ı kaydet</Button>
          <Button size="small" variant="secondary" onClick={testPopiIntegration} disabled={!popiIntegration?.enabled || popiConfigBusy} isLoading={popiConfigBusy}>Bağlantıyı test et</Button>
          {!integrationsLoading && !integrationsError ? <Text size="xsmall" className="text-ui-fg-muted">{popiReadiness.detail}</Text> : null}
        </div>
        {popiConfigMessage ? <Text size="small" className="text-ui-fg-subtle">{popiConfigMessage}</Text> : null}
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <Heading level="h3">Popi AI sohbeti</Heading>
          <div className="max-h-72 overflow-y-auto flex flex-col gap-y-2">
            {popiChatMessages.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">AI sağlayıcısını bağladıktan sonra sipariş, satıcı, ürün veya arayüz geliştirme hakkında Popi'ye yaz.</Text>
            ) : popiChatMessages.map((message, index) => (
              <div key={index} className={message.role === "user" ? "self-end max-w-[90%] rounded-lg bg-ui-bg-subtle p-3" : "self-start max-w-[90%] rounded-lg border p-3"}>
                <Text size="small" weight="plus">{message.role === "user" ? "Sen" : "Popi"}</Text>
                <Text size="small">{message.content}</Text>
              </div>
            ))}
          </div>
          <textarea value={popiChatInput} onChange={(event) => setPopiChatInput(event.target.value)} rows={2}
            placeholder="Popi'ye ne yapmak istediğini yaz…"
            className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2 outline-none" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="small" onClick={sendPopiMessage} disabled={!popiIntegration?.enabled || !popiChatInput.trim()} isLoading={popiChatBusy}>Mesaj gönder</Button>
            {!popiIntegration?.enabled ? <Text size="xsmall" className="text-ui-fg-muted">Önce AI sağlayıcısını kaydet ve etkinleştir.</Text> : null}
          </div>
          {popiChatError ? <Text size="small" className="text-ui-fg-error">{popiChatError}</Text> : null}
        </div>
      </Container>
      </TaskPane>
      <TaskPane id="automations" active={activeTask}>
      <Container id="automations" className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Otomasyonlar</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Commerce üzerinden yeni sipariş oluşturma ve Mercury Admin üzerinden yapılan sipariş durum değişiklikleri otomatik tetikleyiciye bağlıdır. Şimdilik yalnızca uygulama içi yönetici bildirimi eylemi çalıştırılabilir.
            </Text>
          </div>
          {!adminToken ? <Badge color="grey">Yönetici bağlantısı gerekli</Badge>
            : automationsLoading ? <Badge color="grey">Kayıtlar okunuyor</Badge>
            : automationsError || !automations ? <Badge color="red">Kayıtlar doğrulanamadı</Badge>
            : <Badge color="grey">{summarizeAutomationRegistry(automations.data).configured} kayıtlı · {summarizeAutomationRegistry(automations.data).enabled} etkin ayar</Badge>}
        </div>
        <div className="rounded-lg border p-3 flex flex-col gap-y-2">
          <Heading level="h3">Otomasyon kapsamı</Heading>
          <Badge color="grey">{AUTOMATION_DELIVERY_EVIDENCE.label}</Badge>
          <Text size="small">{AUTOMATION_DELIVERY_EVIDENCE.detail}</Text>
          <Text size="small">Bağlı olaylar: Commerce yeni sipariş ve Mercury Admin sipariş durum değişiklikleri.</Text>
          <Text size="small">Bu akışlara henüz bağlı olmayanlar: satıcı paneli sipariş durum değişiklikleri, ödeme onayı/webhook, iade/geri ödeme, stok veya fiyat değişiklikleri, satıcı başvuru/onayı. Mevcut stok ve fiyat kayıt işlemleri ayrı çalışır; otomatik bildirim teslimatı değildir.</Text>
          <Text size="small">n8n bu panele bağlı veya çalışır durumda doğrulanmadı. 27.12.2026 denetiminde Render derlemesi kota nedeniyle başarısızdı. Bu panel canlı n8n sağlık kontrolü yapmaz.</Text>
          <Text size="xsmall" className="text-ui-fg-muted">Etkin ayar, bir akışın gerçekten çalıştığını veya bildirimin okunduğunu kanıtlamaz. Sunucunun çalışma geçmişini kontrol et. E-posta, SMS, harici webhook ve ödeme eylemleri burada bağlı değil.</Text>
          {automations && !automationsError ? <Text size="xsmall" color="secondary">Bağlı tetikleyici ve bildirim eylemi olan etkin kayıt: {summarizeAutomationRegistry(automations.data).enabledWired}</Text> : null}
        </div>
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <Heading level="h3">Yeni otomasyon oluştur</Heading>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Otomasyon adı</Text>
              <input value={automationName} onChange={(event) => setAutomationName(event.target.value)} maxLength={120} placeholder="Örn. Sipariş kargoya verildi bildirimi" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1">
              <Text size="small" weight="plus">Tetikleyici</Text>
              <select value={automationTrigger} onChange={(event) => setAutomationTrigger(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                {Object.entries(AUTOMATION_TRIGGER_LABELS).map(([trigger, label]) => <option key={trigger} value={trigger}>{label}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-y-1 md:col-span-2">
              <Text size="small" weight="plus">Bildirim başlığı</Text>
              <input value={automationTitle} onChange={(event) => setAutomationTitle(event.target.value)} maxLength={160} placeholder="Popitry otomasyon bildirimi" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
            </div>
            <div className="flex flex-col gap-y-1 md:col-span-2">
              <Text size="small" weight="plus">Yöneticiye gönderilecek mesaj</Text>
              <textarea value={automationBody} onChange={(event) => setAutomationBody(event.target.value)} maxLength={2000} rows={3} placeholder="Sipariş durumu değiştiğinde yöneticilere gönderilecek bildirim." className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2 outline-none" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="small" onClick={createAutomation} isLoading={automationSaveBusy}>Otomasyonu kaydet</Button>
            <Text size="xsmall" className="text-ui-fg-muted">Akış Supabase'e etkin ayar olarak kaydedilir. Bağlı olay çağrısında deneme yapılır; kalıcı kuyruk ve yeniden başlatma sonrası teslimat doğrulanmadı.</Text>
          </div>
        </div>
        {!adminToken ? <Text size="small" className="text-ui-fg-subtle">Otomasyon kayıtlarını okumak için yönetici hesabına bağlan.</Text>
          : automationsLoading ? <Skeleton className="h-8 w-full" />
          : automationsError || !automations ? (
            <div className="rounded-lg border p-3 flex flex-col gap-y-2">
              <Text size="small">Kayıtlar okunamadı; bu, hiç otomasyon olmadığı anlamına gelmez.</Text>
              <Button size="small" variant="secondary" onClick={() => void refetchAutomations()}>Tekrar kontrol et</Button>
            </div>
          ) : (
          <div className="flex flex-col gap-y-3">
            {automations.data.map((flow) => (
              <div key={flow.id} className="rounded-lg border p-3 flex flex-col gap-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 flex flex-col">
                    <Text size="small" weight="plus">{flow.name}</Text>
                    <Text size="xsmall" color="secondary">{automationTriggerLabel(flow.trigger) || flow.trigger} → {flow.action} · Sunucudaki başarılı çalışma sayacı: {flow.executionCount} · Son başarı: {formatDate(flow.last_executed_at || undefined)}</Text>
                    {!supportsAutomaticNotification(flow) ? <Text size="xsmall" color="danger">Bu tetikleyici veya eylem otomatik olarak bağlı değil.</Text> : null}
                  </div>
                  <Badge color={flow.isActive ? "green" : "grey"}>{flow.isActive ? "Etkin ayar" : "Pasif"}</Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="small" variant="secondary" onClick={() => toggleAutomation(flow)} isLoading={automationActionBusyId === flow.id}>{flow.isActive ? "Duraklat" : "Etkinleştir"}</Button>
                  <Button size="small" variant="secondary" onClick={() => runAutomation(flow)} disabled={!flow.isActive} isLoading={automationActionBusyId === flow.id}>Elle çalıştır (gerçek bildirim)</Button>
                  <Button size="small" variant="secondary" onClick={() => loadAutomationRuns(flow)} isLoading={automationActionBusyId === flow.id}>Çalışma geçmişi</Button>
                  <Button size="small" variant="danger" onClick={() => deleteAutomation(flow)} isLoading={automationActionBusyId === flow.id}>Sil</Button>
                </div>
                {automationRunsFor === flow.id ? (
                  <div className="rounded-md bg-ui-bg-subtle p-2 flex flex-col gap-y-2">
                    <Text size="xsmall" weight="plus">Son çalışmalar</Text>
                    {automationActionBusyId === flow.id ? <Skeleton className="h-6 w-full" /> : automationRunsError ? (
                      <Text size="xsmall" color="danger">Geçmiş doğrulanamadı: {automationRunsError}</Text>
                    ) : automationRuns.length ? automationRuns.slice(0, 10).map((run) => (
                      <div key={run.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-1">
                        <Text size="xsmall">{formatDate(run.started_at)} · {run.status}</Text>
                        {run.error ? <Text size="xsmall" color="danger">{run.error}</Text> : (
                          <Text size="xsmall" color="secondary">{run.trigger}{typeof run.output?.notifiedAdmins === "number" ? " · Kaydedildiği bildirilen yönetici bildirimi: " + run.output.notifiedAdmins : ""}</Text>
                        )}
                      </div>
                    )) : <Text size="xsmall" className="text-ui-fg-muted">Henüz çalışma kaydı yok.</Text>}
                  </div>
                ) : null}
              </div>
            ))}
            {!automations.data.length ? <Text size="small" className="text-ui-fg-subtle">API doğrulandı; henüz tanımlı otomasyon yok.</Text> : null}
          </div>
        )}
        {automationMessage ? <Text size="small" className="text-ui-fg-subtle">{automationMessage}</Text> : null}
      </Container>
      </TaskPane>
      <TaskPane id="apps" active={activeTask}>
      <div id="apps" className="flex flex-col gap-y-2">
        <Heading level="h2">Canlı Popitry uygulamaları</Heading>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <LinkCard
            title="Müşteri mağazası"
            description="Popitry+ kataloğu, sepet, kapıda ödeme ve sipariş takibi."
            href={CUSTOMER_STORE_URL}
            action="Müşteri sitesini aç"
          />
          <LinkCard
            title="Satıcı paneli"
            description="Satıcıların mağaza, ürün, stok ve sipariş yönetimi."
            href={SELLER_PORTAL_URL}
            action="Satıcı panelini aç"
          />
          <LinkCard
            title="Ziyaretçi ve performans analitiği"
            description="Cloudflare Web Analytics: ziyaretler, sayfa görüntülemeleri, yönlendiren kaynaklar, cihazlar ve gerçek kullanıcı performansı."
            href="https://dash.cloudflare.com/?to=/:account/web-analytics"
            action="Trafik raporlarını aç"
          />
        </div>
      </div>
      <Container className="flex flex-col gap-y-3">
        <Heading level="h2">Görsel düzenleyici bağlantısı</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Web ana sayfa widget’larını Popitry içindeki düzenleyicide yönetebilirsin. Taslak önizleme yayın değildir. Flutter Canvas ayrı ve yetki gerektiren bir çalışma alanıdır; giriş ekranı erişilebilir, ancak düzenleme belgesi ve Flutter yayınlama akışı henüz doğrulanmadı.
        </Text>
        <div className="flex flex-wrap gap-2">
          <Button size="small" asChild><Link to={{ hash: "#web-widget-editor" }}>Popitry görsel düzenleyicisini aç</Link></Button>
          <Button size="small" variant="secondary" asChild><a href={CANVAS_URL} target="_blank" rel="noopener noreferrer">Flutter Canvas girişini aç</a></Button>
        </div>
      </Container>
      <Container className="flex flex-col gap-y-2">
        <Heading level="h2">Veri kaynağı ve yönetim kapsamı</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Bu merkezdeki ürün, sipariş, mağaza, kategori, banner, satış ve finans kayıtları Popitry üretim Supabase veritabanından okunur. Eski Mercury örnek veritabanının kayıtları Popitry müşteri verisi olarak gösterilmez.
        </Text>
      </Container>
      </TaskPane>
      </WorkspacePane>
      <WorkspacePane id="develop" active={activeWorkspace}>
        <Container id="develop" className="flex min-w-0 flex-col gap-y-3">
          <Heading level="h2">Geliştir ve yayınla</Heading>
          <Text size="small" className="text-ui-fg-subtle">Kod ve yayın durumuna bak. Bu ekrandan canlıya alma veya geri alma henüz bağlı değil.</Text>
          <Badge color="grey">Yayın API bağlantısı doğrulanmadı</Badge>
          <ReleaseStatusPanel />
          <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Sağlayıcı panoları</summary><div className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
            <LinkCard title="Müşteri mağazası · GitHub" description="Kaynak, dallar, PR ve test sonuçları. Canlı sürüm için ayrıca dağıtımı doğrula." href="https://github.com/popitrycompny-cpu/popitry-plus" action="Depoyu aç" />
            <LinkCard title="Commerce · GitHub" description="Sipariş, stok, finans, müşteri ve satıcı iş mantığı." href="https://github.com/popitrycompny-cpu/popitry-ecommerce" action="Depoyu aç" />
            <LinkCard title="Popitry yönetim · GitHub" description="Yönetim paneli ve mevcut altyapı kaynakları." href="https://github.com/popitrycompny-cpu/mercurjs-for-railway-boilerplate-bootstrap" action="Depoyu aç" />
            <LinkCard title="Cloudflare yayını" description="Mağaza ve yönetim arayüzü dağıtım panosu. Bu bağlantı yayının başarılı olduğunu kanıtlamaz." href="https://dash.cloudflare.com/" action="Cloudflare’ı aç" />
            <LinkCard title="Render backend" description="Mevcut API derleme ve yayın durumu; canlı sürümü sağlayıcıda doğrula." href="https://dashboard.render.com/web/srv-dcfagbl6e07s73c3vs30" action="Render’ı aç" />
          </div></details>
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">Güvenli yayın yönetimi için eksikler</summary>
            <Text size="small" className="mt-2 text-ui-fg-subtle">GitHub, Cloudflare ve Render işlemleri için doğrulanmış sunucu bağlantıları, ayrı rol kontrolleri, test sonucu, sürüm onayı ve denetim kaydı gerekir. Ham SQL, terminal veya erişim anahtarları bu ekrana taşınmaz. Oracle geçişi planlanabilir; şu anda canlı altyapı değiştirilmedi.</Text>
          </details>
        </Container>
      </WorkspacePane>
    </div>
  )
}


export default PopitryControlCenterPage
