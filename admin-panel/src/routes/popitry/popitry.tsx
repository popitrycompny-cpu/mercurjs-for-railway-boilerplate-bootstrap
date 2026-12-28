import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"

import { backendUrl, sdk } from "../../lib/client"
import { readMercuryHealth } from "../../lib/mercury-health"
import { readFinanceSnapshot, formatExactFinanceAmount } from "../../lib/popitry-finance-summary"
import { readDashboardSnapshot, readAnalyticsSnapshot } from "../../lib/popitry-admin-metrics"
import { PopitryFinanceRecords } from "../../components/popitry-finance-records"
import { readSecurityOverview, readStaffOverview, readStaffPreview, staffStatusRequest, readStaffStatusResult } from "../../lib/popitry-security-overview"
import { ORDER_FILTERS, orderPagePath, readOrderPage, permittedOrderTransitions, verifiedOrderStatusChange, verifiedCashOnDeliveryConfirmation } from "../../lib/popitry-admin-orders"
import type { AdminOrder } from "../../lib/popitry-admin-orders"
import { PopitryOrderDetails } from "../../components/popitry-order-details"
import { visibleRecords, mayManageRecord } from "../../lib/production-records"
import { layoutPayload, moveWidget, readWidgetLayout } from "../../lib/popitry-web-widget-layout"
import { getPlusWidgetOrder, loadPlusWidgetLayout, publishPlusWidgetOrder, readPublishedPlusLayout } from "../../lib/popitry-plus-layout"
import type { PlusLayoutPage } from "../../lib/popitry-plus-layout"
import { readPublicHeroCatalog } from "../../lib/popitry-hero-products"
import { appendMerchandiseId, MAX_FEATURED_PRODUCTS, MAX_HOME_CATEGORIES, readPublicHomeCategories } from "../../lib/popitry-home-merchandising"
import type { MerchandiseOption } from "../../lib/popitry-home-merchandising"
import { formatSaveVerification, readPublicSiteSettings, saveSiteSettings, saveThemeSettings, verifyPublicBanner } from "../../lib/popitry-settings-save"
import { AUTOMATION_TRIGGER_LABELS, automationTriggerLabel, supportsAutomaticNotification, readAutomationFlows, readAutomationRuns, summarizeAutomationRegistry, describeManualAutomationResult } from "../../lib/popitry-automation-contract"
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
const CANVAS_URL = "https://fluttercanvas-studio.pages.dev"
const PUBLIC_SETTINGS_URL = "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/settings/public"
const PUBLIC_PRODUCTS_URL = new URL("../products/public", PUBLIC_SETTINGS_URL).href
const PUBLIC_BANNERS_URL = new URL("../banners/active", PUBLIC_SETTINGS_URL).href
const PUBLIC_CATEGORIES_URL = new URL("../categories/home", PUBLIC_SETTINGS_URL).href
const PUBLIC_PLUS_LAYOUT_URL = new URL("../pages/home-plus", PUBLIC_SETTINGS_URL).href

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

type UiThemeSettings = {
  primaryColor: string
  secondaryColor: string
  accentColor: string
  fontFamily: string
  buttonRadius: number
  cardRadius: number
  darkMode: boolean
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
  effectiveActive: boolean
  updatedAt: string | null
  canChangeStatus: boolean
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
  category?: string
  isDemo?: boolean
  sellerRevision?: string | null
  updatedAt?: string | null
}

type LiveCategory = {
  _id: string
  id?: string
  name: string
  slug?: string
  isActive?: boolean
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
  orderId: string
  status: string
  reason: string
  requestedAmount: string
  currency: string
  refundMethod: string
  resolutionNote: string|null
  requestedAt: string
  updatedAt: string
  scopeVerified: boolean
  allowedStatuses: string[]
  refundProofId: string|null
  verifiedRefundId: string|null
}

type LiveDispute = {
  id: string
  _id?: string
  orderId: string
  subject: string
  description: string
  category: string
  status: string
  priority: string
  resolution: string|null
  createdAt: string
  updatedAt: string
  scopeVerified: boolean
  allowedStatuses: string[]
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
  Number(value || 0).toLocaleString("tr-TR")

const formatMoney = (value?: number) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 2,
  }).format(Number(value || 0))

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
  <Container className="flex flex-col gap-y-2">
    <Text size="small" className="text-ui-fg-subtle">{label}</Text>
    {loading ? <Skeleton className="h-8 w-24" /> : (
      <Heading level="h1">{value ?? "—"}</Heading>
    )}
    {hint ? <Text size="xsmall" className="text-ui-fg-muted">{hint}</Text> : null}
  </Container>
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
  <Container className="flex flex-col gap-y-3">
    <div className="flex flex-col gap-y-1">
      <Heading level="h2">{title}</Heading>
      <Text size="small" className="text-ui-fg-subtle">{description}</Text>
    </div>
    <div>
      <Button size="small" variant="secondary" asChild>
        <a href={href} target="_blank" rel="noopener noreferrer">{action}</a>
      </Button>
    </div>
    <Text size="xsmall" className="text-ui-fg-muted break-all">{href}</Text>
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

const PopitryControlCenterPage = () => {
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
  const [plusPage, setPlusPage] = useState<PlusLayoutPage | null>(null)
  const [plusWidgetTouched, setPlusWidgetTouched] = useState(false)
  const [plusWidgetBusy, setPlusWidgetBusy] = useState(false)
  const [plusNeedsReload, setPlusNeedsReload] = useState(false)
  const [plusWidgetMessage, setPlusWidgetMessage] = useState("")
  const plusOperation = useRef(0)
  const plusFlight = useRef<number | null>(null)
  const plusTokenRef = useRef(adminToken)
  plusTokenRef.current = adminToken
  const queryClient = useQueryClient()
  useEffect(() => {
    plusOperation.current++
    plusFlight.current = null
    setPlusPage(null)
    setPlusWidgetTouched(false)
    setPlusWidgetBusy(false)
    setPlusNeedsReload(false)
    setPlusWidgetMessage("")
    setWebWidgetOrder([])
    return () => { plusOperation.current++; plusFlight.current = null }
  }, [adminToken])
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
  useEffect(() => {
    if (window.location.hash === "#web-widget-editor") {
      requestAnimationFrame(() => document.getElementById("web-widget-editor")?.scrollIntoView({ block: "start" }))
    }
  }, [])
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
  const [productDialogOpen, setProductDialogOpen] = useState(false)
  const [productPage,setProductPage]=useState(1)
  const productCreateKeyRef=useRef<string|null>(null)
  const pendingProductKey=()=>{
    if(productCreateKeyRef.current)return productCreateKeyRef.current
    try{const stored=window.sessionStorage.getItem("popitry-admin-product-request");if(stored&&/^[A-Za-z0-9_-]{16,128}$/.test(stored)){productCreateKeyRef.current=stored;return stored}}catch(_){}
    const key=crypto.randomUUID()
    productCreateKeyRef.current=key
    try{window.sessionStorage.setItem("popitry-admin-product-request",key)}catch(_){}
    return key
  }
  const clearProductKey=()=>{
    productCreateKeyRef.current=null
    try{window.sessionStorage.removeItem("popitry-admin-product-request")}catch(_){}
  }
  useEffect(()=>{setProductPage(1)},[adminToken])
  const [productEditId, setProductEditId] = useState("")
  const [productEditRevision,setProductEditRevision]=useState<string|null>(null)
  const [productEditUpdatedAt,setProductEditUpdatedAt]=useState<string|null>(null)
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
  const [orderShippingDrafts,setOrderShippingDrafts]=useState<Record<string,{carrier:string;tracking:string}>>({})
  const [orderPage,setOrderPage]=useState(1)
  const [orderSearch,setOrderSearch]=useState("")
  const [orderAppliedSearch,setOrderAppliedSearch]=useState("")
  const [orderFilter,setOrderFilter]=useState("")
  const [orderDetailId,setOrderDetailId]=useState("")
  useEffect(()=>{setOrderPage(1);setOrderSearch("");setOrderAppliedSearch("");setOrderFilter("");setOrderDetailId("");setOrderStatusDrafts({});setOrderShippingDrafts({});setOrderSaveBusyId("")},[adminToken])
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
  const [returnNotes,setReturnNotes]=useState<Record<string,string>>({})
  const [returnPage,setReturnPage]=useState(1)
  const [disputePage,setDisputePage]=useState(1)
  useEffect(()=>{setReturnPage(1);setDisputePage(1);setReturnNotes({})},[adminToken])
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

  // Use only the current existing Mercury session; a delayed response must
  // not clear a different session or trigger a subsequent publication.
  async function plusAdminRequest(session: string, endpoint: string, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<unknown> {
    const current = () => plusTokenRef.current === session && getPopitryAdminToken() === session
    if (!current()) throw new Error("Yönetici oturumu değişti.")
    const response = await fetch(ADMINIUM_FUNCTION_URL + endpoint, {
      method, headers: { apikey: ADMINIUM_PUBLISHABLE_KEY, authorization: "Bearer " + session, accept: "application/json", ...(body !== undefined ? {"content-type": "application/json"} : {}) },
      ...(body !== undefined ? {body: JSON.stringify(body)} : {}),
      credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
    })
    const payload = await response.json().catch(() => ({}))
    if (!current()) throw new Error("Yönetici oturumu değişti.")
    if (response.status === 401) {
      clearPopitryAdminToken()
      ssoAutoAttempted.current = false
      setAdminToken(null)
      throw new Error("Yönetici oturumu sona erdi. Yeniden bağlan.")
    }
    if (!response.ok) throw new Error(payload?.message || "Plus düzen API'si yanıt vermedi.")
    return payload
  }
  const plusLayoutQuery = useQuery({
    queryKey: ["popitry-control-center", "plus-widget-revision", adminToken],
    enabled: Boolean(adminToken),
    staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false,
    queryFn: () => {
      const session = adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return loadPlusWidgetLayout((path, method, body) => plusAdminRequest(session, path, method, body))
    },
  })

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
      const session=adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readDashboardSnapshot(await plusAdminRequest(session, "/api/dashboard/stats", "GET"))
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
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const session=adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readAnalyticsSnapshot(await plusAdminRequest(session, "/api/analytics/summary?days=30", "GET"),30)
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
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const session=adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readSecurityOverview(await plusAdminRequest(session, "/api/security/stats", "GET"))
    },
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
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const session = adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readFinanceSnapshot(await plusAdminRequest(session, "/api/finance/summary", "GET"))
    },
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
    enabled: Boolean(adminToken),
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
    enabled: Boolean(adminToken),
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
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const session=adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readStaffPreview(await plusAdminRequest(session, "/api/admin-v2/staff?limit=100", "GET"))
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: staffOverview,
    isPending: staffOverviewLoading,
    isError: staffOverviewError,
    refetch: refetchStaffOverview,
  } = useQuery({
    queryKey: ["popitry-control-center", "team-overview", adminToken],
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const session=adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readStaffOverview(await plusAdminRequest(session, "/api/admin-v2/staff/summary", "GET"))
    },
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
    queryKey: ["popitry-control-center","live-products",adminToken,productPage],
    enabled: Boolean(adminToken),
    queryFn: async()=>{
      const session=adminToken;if(!session)throw new Error("Yönetici oturumu gerekli.")
      const v=await plusAdminRequest(session,`/api/products?limit=50&page=${productPage}`,"GET") as EntityListResponse<LiveProduct>&{schemaVersion?:number}
      if(v.schemaVersion!==1||v.page!==productPage||v.limit!==50||!Number.isSafeInteger(v.total)||v.total<0||!Array.isArray(v.data)||
        v.data.length!==Math.min(50,Math.max(0,v.total-(productPage-1)*50))||v.pagination?.total!==v.total||v.pagination.totalPages!==Math.max(1,Math.ceil(v.total/50))||
        new Set(v.data.map(x=>x.id)).size!==v.data.length||v.data.some(x=>!x.id||!x.sellerRevision||!/^\d+$/.test(x.sellerRevision)))throw new Error("Katalog sayfası doğrulanamadı.")
      return v
    },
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
    queryKey: ["popitry-control-center", "live-orders", adminToken, orderPage, orderAppliedSearch, orderFilter],
    enabled: Boolean(adminToken),
    queryFn: async () => {
      const session=adminToken
      if (!session) throw new Error("Yönetici oturumu gerekli.")
      return readOrderPage(await plusAdminRequest(session, orderPagePath(orderPage,orderAppliedSearch,orderFilter), "GET"),orderPage,12,orderFilter)
    },
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const {
    data: liveCategories,
    isPending: liveCategoriesLoading,
    refetch: refetchLiveCategories,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-categories", adminToken],
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<EntityListResponse<LiveCategory>>("/api/categories?limit=100&page=1"),
    staleTime: 60_000,
    retry: 1,
  })

  const {
    data: liveStores,
    isPending: liveStoresLoading,
    refetch: refetchLiveStores,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-stores", adminToken],
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<EntityListResponse<LiveStore>>("/api/stores?limit=100&page=1"),
    staleTime: 60_000,
    retry: 1,
  })

  const {
    data: liveUsers,
    isPending: liveUsersLoading,
    refetch: refetchLiveUsers,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-users", adminToken, userRoleFilter, userSearch],
    enabled: Boolean(adminToken),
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
    refetch: refetchMediaAssets,
  } = useQuery({
    queryKey: ["popitry-control-center", "media-assets", adminToken],
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<EntityListResponse<LiveMediaAsset>>("/api/media/assets?limit=60&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveBanners,
    isPending: liveBannersLoading,
    refetch: refetchLiveBanners,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-banners", adminToken],
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<EntityListResponse<LiveBanner>>("/api/banners?limit=12&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveReviews,
    isPending: liveReviewsLoading,
    refetch: refetchLiveReviews,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-reviews", adminToken],
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<EntityListResponse<LiveReview>>("/api/reviews?limit=50&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const {
    data: liveCoupons,
    isPending: liveCouponsLoading,
    refetch: refetchLiveCoupons,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-coupons", adminToken],
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<EntityListResponse<LiveCoupon>>("/api/coupons?limit=50&page=1"),
    staleTime: 30_000,
    retry: 1,
  })

  const readAftercarePage=async<T extends LiveReturn|LiveDispute>(resource:"returns"|"disputes",page:number)=>{
    const session=adminToken;if(!session)throw new Error("Yönetici oturumu gerekli.")
    const v=await plusAdminRequest(session,`/api/${resource}?limit=50&page=${page}`,"GET") as EntityListResponse<T>&{schemaVersion?:number;resource?:string}
    if(v.schemaVersion!==1||v.resource!==resource||v.page!==page||v.limit!==50||!Number.isSafeInteger(v.total)||v.total<0||!Array.isArray(v.data)||
      v.data.length!==Math.min(50,Math.max(0,v.total-(page-1)*50))||v.pagination?.total!==v.total||v.pagination.totalPages!==Math.max(1,Math.ceil(v.total/50))||
      new Set(v.data.map(x=>x.id)).size!==v.data.length||v.data.some(x=>!x.id||!x.updatedAt||!Array.isArray(x.allowedStatuses)||typeof x.scopeVerified!=="boolean"||!x.scopeVerified&&x.allowedStatuses.length>0))throw new Error("Destek sayfası doğrulanamadı.")
    return v
  }
  const {data:liveReturns,isPending:liveReturnsLoading,isError:liveReturnsError,refetch:refetchLiveReturns}=useQuery({
    queryKey:["popitry-control-center","live-returns",adminToken,returnPage],enabled:Boolean(adminToken),
    queryFn:()=>readAftercarePage<LiveReturn>("returns",returnPage),staleTime:30_000,retry:1,
  })
  const {data:liveDisputes,isPending:liveDisputesLoading,isError:liveDisputesError,refetch:refetchLiveDisputes}=useQuery({
    queryKey:["popitry-control-center","live-disputes",adminToken,disputePage],enabled:Boolean(adminToken),
    queryFn:()=>readAftercarePage<LiveDispute>("disputes",disputePage),staleTime:30_000,retry:1,
  })
  const {
    data: liveNotifications,
    isPending: liveNotificationsLoading,
    refetch: refetchLiveNotifications,
  } = useQuery({
    queryKey: ["popitry-control-center", "live-notifications", adminToken],
    enabled: Boolean(adminToken),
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
    enabled: Boolean(adminToken),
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
    enabled: Boolean(adminToken),
    queryFn: () => adminRequest<UiThemeSettings>("/api/ui/theme"),
    staleTime: 15_000,
  })

  const popiIntegration = integrations?.integrations?.find((item) => item.integration_key === "popi")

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
    setPopiHealthPath("/models")
  }, [popiIntegration?.integration_key, popiIntegration?.provider, popiIntegration?.base_url, popiIntegration?.model])

  useEffect(() => {
    const settings = siteSettings?.settings
    if (!settings) return
    setSiteName(settings.siteName || "Popitry")
    setLogoUrl(settings.logoUrl || "")
    setFaviconUrl(settings.faviconUrl || "")
    setAppIconUrl(settings.appIconUrl || "")
    const header = settings.homeHeader || {}
    setHeaderBrandName(header.brandName || settings.siteName || "Popitry")
    setHeaderSearchPlaceholder(header.searchPlaceholder || "Ürün, kategori veya marka ara")
    setHeaderShowFavorites(header.showFavorites !== false)
    setHeaderShowNotifications(header.showNotifications !== false)
    setHeaderShowCart(header.showCart !== false)
    if (!webOrderTouched) {
      const layout = readWidgetLayout(header, ORIGINAL_WEB_ORDER, [])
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
    setSiteDescription(settings.siteDescription || "")
    setAnnouncementText(settings.announcementText || "")
    setMaintenanceMode(settings.maintenanceMode === true)
    setMaintenanceTitle(settings.maintenanceTitle || "Sistem Bakımda")
    setMaintenanceMessage(settings.maintenanceMessage || "")
    setAppKillSwitch(settings.appKillSwitch === true)
    const splash = settings.splashScreen || {}
    setSplashEnabled(splash.enabled === true)
    setSplashTitle(splash.title || "")
    setSplashBadge(splash.badge || "")
    setSplashSubtitle(splash.subtitle || "")
    setSplashImage(splash.image || "")
    setSplashBackgroundColor(splash.backgroundColor || "#0A0A14")
    setSplashGradientColor(splash.gradientColor || "#1E1B4B")
    setSplashAccentColor(splash.accentColor || "#A855F7")
    setSplashDurationSeconds(Math.max(1, Math.min(15, Number(splash.durationSeconds || 3))))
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

  useEffect(() => {
    if (!adminToken || plusWidgetTouched || plusWidgetBusy || plusNeedsReload || !plusLayoutQuery.data) return
    const current = plusLayoutQuery.data
    setPlusPage(current)
    if (current.status !== "EMPTY") setWebWidgetOrder(getPlusWidgetOrder(current))
    else if (siteSettings?.settings) setWebWidgetOrder(readWidgetLayout(siteSettings.settings.homeHeader, ORIGINAL_WEB_ORDER, []).order)
  }, [adminToken, plusLayoutQuery.data, plusWidgetTouched, plusWidgetBusy, plusNeedsReload, siteSettings])

  const plusControlDisabled = !adminToken || !plusPage || plusWidgetBusy || plusNeedsReload ||
    (plusPage.status === "EMPTY" && (!siteSettings?.settings || siteSettingsError))

  const reloadPlusWidgets = async () => {
    const session=adminToken
    if (!session || plusFlight.current !== null) return
    const operation=++plusOperation.current
    plusFlight.current=operation
    const current=()=>plusOperation.current===operation && plusTokenRef.current===session && getPopitryAdminToken()===session
    setPlusWidgetBusy(true)
    setPlusWidgetMessage("")
    try {
      const loaded = await plusLayoutQuery.refetch()
      if (!current()) return
      if (loaded.isError || !loaded.data) throw new Error("Güncel Plus revizyonu alınamadı.")
      setPlusPage(loaded.data)
      setWebWidgetOrder(loaded.data.status==="EMPTY" ? readWidgetLayout(siteSettings?.settings?.homeHeader, ORIGINAL_WEB_ORDER, []).order : getPlusWidgetOrder(loaded.data))
      setPlusNeedsReload(false)
      setPlusWidgetTouched(false)
      setPlusWidgetMessage("Güncel revizyon yüklendi.")
    } catch (error) {
      if (current()) { setPlusPage(null); setPlusNeedsReload(true); setPlusWidgetMessage(error instanceof Error?error.message:"Plus düzeni alınamadı.") }
    } finally {
      if (plusFlight.current===operation) { plusFlight.current=null; setPlusWidgetBusy(false) }
    }
  }

  const savePlusWidgets = async () => {
    const session=adminToken
    if (!session || !plusPage || plusControlDisabled || plusFlight.current!==null || (!plusWidgetTouched && plusPage.status!=="DRAFT")) return
    const operation=++plusOperation.current
    plusFlight.current=operation
    const current=()=>plusOperation.current===operation && plusTokenRef.current===session && getPopitryAdminToken()===session
    setPlusWidgetBusy(true)
    setPlusWidgetMessage("")
    try {
      const saved=await publishPlusWidgetOrder({
        request:(path,method,body)=>plusAdminRequest(session,path,method,body),
        readPublished:()=>readPublishedPlusLayout(PUBLIC_PLUS_LAYOUT_URL),
        isCurrent:current,current:plusPage,order:webWidgetOrder,
      })
      if (!current()) return
      queryClient.setQueryData(["popitry-control-center","plus-widget-revision",session],saved)
      setPlusPage(saved)
      setPlusWidgetTouched(false)
      setPlusWidgetMessage("Revizyon " + saved.revision + " müşteri API’sinden doğrulandı. Müşteri sayfasını yenile; görsel test ayrıca yapılır.")
    } catch (error) {
      if (current()) {
        setPlusPage(null)
        setPlusNeedsReload(true)
        setPlusWidgetMessage((error instanceof Error?error.message:"Plus yayını doğrulanamadı.")+" Yeniden yazmadan önce sunucudan güncel revizyonu yükleyin.")
      }
    } finally {
      if (plusFlight.current===operation) { plusFlight.current=null; setPlusWidgetBusy(false) }
    }
  }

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

      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/settings", {
        method: "PUT",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          authorization: "Bearer " + adminToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({ commerce: { taxProfiles, shippingZones } }),
      })
      const payload = await response.json()
      if (response.status === 401) {
        try { clearPopitryAdminToken() } catch {}
        ssoAutoAttempted.current = false
      setAdminToken(null)
        throw new Error("Yönetici oturumu sona erdi. Tekrar bağlan.")
      }
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.message || "Kargo ve vergi ayarları kaydedilemedi.")
      }
      setLogisticsSaveMessage("Türkiye kargo ve vergi ayarları kaydedildi. Ürün türlerine göre farklı vergi oranları mali müşavir onayıyla ayrıca tanımlanmalı.")
      await refetchSiteSettings()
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
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/settings", {
        method: "PUT",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          authorization: "Bearer " + adminToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          commerce: {
            paymentMethods: {
              cash_on_delivery: {
                enabled: codEnabled,
                maxOrderTotal,
              },
            },
          },
        }),
      })
      const payload = await response.json()
      if (response.status === 401) {
        try { clearPopitryAdminToken() } catch {}
        ssoAutoAttempted.current = false
      setAdminToken(null)
        throw new Error("Yönetici oturumu sona erdi. Tekrar bağlan.")
      }
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.message || "Ödeme ayarları kaydedilemedi.")
      }
      setPaymentSaveMessage("Kapıda ödeme ayarı kaydedildi. Checkout API'si ve veritabanı üst limiti sunucu tarafında uygular.")
      await refetchSiteSettings()
    } catch (error) {
      setPaymentSaveMessage(error instanceof Error ? error.message : "Ödeme ayarları kaydedilemedi.")
    } finally {
      setPaymentSaveBusy(false)
    }
  }

  const saveWebLayout = async () => {
    if (!adminToken || !siteSettings?.settings || siteSettingsError || !webOrderTouched) return
    setWebLayoutBusy(true)
    setWebLayoutMessage("")
    try {
      // Optional widget ordering has its own revision transaction. Core
      // merchandising controls retain their verified site_settings route.
      const layoutSettings = layoutPayload({ order: webWidgetOrder, showHero: webShowHero, useCmsHeroImageLink, showFeaturedProducts: webShowFeaturedProducts, showCategories: webShowCategories, showRecentProducts: webShowRecentProducts, heroProductId: webHeroProductId, heroSideProductId: webHeroSideProductId, featuredProductIds, homeCategoryIds })
      Reflect.deleteProperty(layoutSettings.homeHeader, "webWidgetOrder")
      const result = await saveSiteSettings(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        layoutSettings,
      )
      setWebLayoutMessage(formatSaveVerification(result))
      if (result.adminReadback && result.publicReadback) {
        setWebOrderTouched(false)
        await refetchSiteSettings()
      }
    } catch (error) {
      setWebLayoutMessage(error instanceof Error ? error.message : "Ana sayfa düzeni kaydedilemedi.")
    } finally {
      setWebLayoutBusy(false)
    }
  }
  const discardWebLayout = () => {
    const layout = readWidgetLayout(siteSettings?.settings?.homeHeader, ORIGINAL_WEB_ORDER, [])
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

  const saveSiteControls = async () => {
    if (!adminToken || !siteSettings?.settings || siteSettingsError) return
    if ((maintenanceMode || appKillSwitch) && !window.confirm(
      appKillSwitch
        ? "ACİL DURDURMA: Müşteri uygulamasını bakım ekranına alacaksın. Devam etmek istiyor musun?"
        : "Bakım modunu açıp müşteri uygulamasını geçici olarak kapatmak istiyor musun?"
    )) return

    setSiteSaveBusy(true)
    setSiteSaveMessage("")
    try {
      const result = await saveSiteSettings(
        (path, method, body) => adminRequest(path, method, body),
        () => readPublicSiteSettings(PUBLIC_SETTINGS_URL),
        {
          siteName,
          logoUrl,
          faviconUrl,
          appIconUrl,
          homeHeader: {
            webAnnouncementText: announcementText,
            webLogoUrl: logoUrl,
            webFaviconUrl: faviconUrl,
            brandName: headerBrandName,
            searchPlaceholder: headerSearchPlaceholder,
            showFavorites: headerShowFavorites,
            showNotifications: headerShowNotifications,
            showCart: headerShowCart,
          },
          siteDescription,
          announcementText,
          maintenanceMode,
          maintenanceTitle,
          maintenanceMessage,
          appKillSwitch,
          splashScreen: {
            enabled: splashEnabled,
            title: splashTitle,
            badge: splashBadge,
            subtitle: splashSubtitle,
            image: splashImage,
            backgroundColor: splashBackgroundColor,
            gradientColor: splashGradientColor,
            accentColor: splashAccentColor,
            durationSeconds: splashDurationSeconds,
          },
        },
      )
      setSiteSaveMessage(formatSaveVerification(result))
      await refetchSiteSettings()
    } catch (error) {
      setSiteSaveMessage(error instanceof Error ? error.message : "Site ayarları kaydedilemedi.")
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
      await refetchUiTheme()
      setThemeSaveMessage(formatSaveVerification(result))
    } catch (error) {
      setThemeSaveMessage(error instanceof Error ? error.message : "Görünüm ayarları kaydedilemedi.")
    } finally {
      setThemeSaveBusy(false)
    }
  }

  const refreshAll = async () => {
    await Promise.all([
      refetchDashboard(),
      refetchMercuryHealth(),
      refetchSiteSettings(),
      refetchUiTheme(),
      refetchSalesAnalytics(),
      refetchSecurity(),
      refetchFinance(),
      refetchIntegrations(),
      refetchAutomations(),
      refetchTeam(),
      refetchStaffOverview(),
      refetchLiveProducts(),
      refetchLiveOrders(),
      refetchLiveCategories(),
      refetchLiveStores(),
      refetchLiveUsers(),
      refetchMediaAssets(),
      refetchLiveBanners(),
    ])
  }

  const resetProductForm = () => {
    setProductEditId("")
    setProductEditRevision(null)
    setProductEditUpdatedAt(null)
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
      setProductEditRevision(product.sellerRevision??null)
      setProductEditUpdatedAt(product.updatedAt??null)
      setProductName(product.name || "")
      setProductSku(product.sku || "")
      setProductDescription(product.description || "")
      setProductPrice(String(product.price ?? ""))
      setProductSalePrice(String(product.salePrice ?? product.sale_price ?? ""))
      setProductStock(String(product.stock ?? product.stock_available ?? 0))
      setProductStatus(product.status || "active")
      setProductCategoryId(product.category || "")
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
    const session=adminToken
    if(!session||productSaveBusy)return
    if(productEditId&&(!productEditRevision||!productEditUpdatedAt)){setProductMessage("Ürünün güncel revizyonu doğrulanamadı; listeyi yenileyin.");return}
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
      const selectedStore = (liveStores?.data || []).filter(mayManageRecord).find((store) => (store._id || store.id) === productStoreId)
      if (!productEditId && !selectedStore) {
        setProductMessage("Yeni ürünü yayınlayabilmek için mağaza seçmelisin.")
        return
      }
      const payload = {
        name: productName.trim(),
        sku: productSku.trim(),
        description: productDescription.trim(),
        category_id: productCategoryId || null,
        ...(productEditId?{expectedRevision:productEditRevision,expectedAt:productEditUpdatedAt}: {requestKey:pendingProductKey(),store_id:productStoreId||null,seller_id:selectedStore?.owner_id||null}),
        price,
        sale_price: salePrice,
        stock_available: stock,
        status: productStatus,
        image_url: productImageUrl.trim(),
      }
      const response=await plusAdminRequest(session,
        productEditId ? "/api/products/" + encodeURIComponent(productEditId) : "/api/products",
        productEditId ? "PUT" : "POST",
        payload,
      )
      if(productEditId){
        const value=response as {success?:boolean;operation?:string;data?:LiveProduct;sellerRevision?:string;updatedAt?:string}
        if(value.success!==true||value.operation!=="update"||value.data?.id!==productEditId||typeof value.sellerRevision!=="string"||
          !/^\d+$/.test(value.sellerRevision)||BigInt(value.sellerRevision)<=BigInt(productEditRevision!)||value.updatedAt===productEditUpdatedAt||
          !value.updatedAt||value.data.name!==payload.name||Number(value.data.stock_available??value.data.stock)!==stock||Number(value.data.price)!==price||value.data.status!==productStatus)
          throw new Error("Kaydedilen ürün sonucu doğrulanamadı; listeyi yenileyin.")
      }else{
        const value=response as {success?:boolean;operation?:string;replayed?:boolean;data?:LiveProduct;sellerRevision?:string;updatedAt?:string}
        if(value.success!==true||value.operation!=="create"||typeof value.replayed!=="boolean"||!value.data?.id||!value.sellerRevision||!/^\d+$/.test(value.sellerRevision)||!value.updatedAt||
          !value.replayed&&(value.data.name!==payload.name||value.data.store_id!==productStoreId||Number(value.data.stock_available??value.data.stock)!==stock||Number(value.data.price)!==price))
          throw new Error("Yeni ürün sonucu doğrulanamadı. Aynı istek anahtarıyla tekrar deneyin.")
        clearProductKey()
        setProductPage(1)
      }
      setProductMessage(productEditId ? "Ürünün kaydedilmiş güncel durumu doğrulandı." : "Ürün kaydı doğrulandı; aynı istek tekrar ürün oluşturmaz.")
      setProductDialogOpen(false)
      await Promise.all([refetchLiveProducts(), refetchLiveStores(), refetchDashboard(), refetchSalesAnalytics()])
    } catch (error) {
      setProductMessage(error instanceof Error ? error.message : "Ürün kaydedilemedi.")
    } finally {
      setProductSaveBusy(false)
    }
  }

  const archiveLiveProduct = async (product: LiveProduct) => {
    if (!mayManageRecord(product)) return
    const session=adminToken,id = product._id || product.id || ""
    if (!session||!id||!product.sellerRevision||!product.updatedAt){setProductMessage("Güncel ürün revizyonu doğrulanamadı; listeyi yenileyin.");return}
    if (!window.confirm(`"${product.name}" ürününü arşivlemek istiyor musun? Ürün silinmez, mağazada pasifleştirilir.`)) return
    setProductMessage("")
    try {
      const response=await plusAdminRequest(session,"/api/products/" + encodeURIComponent(id), "DELETE",{expectedRevision:product.sellerRevision,expectedAt:product.updatedAt}) as {success?:boolean;operation?:string;data?:LiveProduct;sellerRevision?:string}
      if(response.success!==true||response.operation!=="archive"||response.data?.id!==id||response.data.status!=="inactive"||!response.sellerRevision||
        !/^\d+$/.test(response.sellerRevision)||BigInt(response.sellerRevision)<=BigInt(product.sellerRevision))throw new Error("Arşivlenen ürün doğrulanamadı.")
      setProductMessage("Ürün güvenli şekilde arşivlendi.")
      await refetchLiveProducts()
    } catch (error) {
      setProductMessage(error instanceof Error ? error.message : "Ürün arşivlenemedi.")
    }
  }

  const clearOrderDrafts = () => { setOrderDetailId("");setOrderStatusDrafts({});setOrderShippingDrafts({}) }
  const updateLiveOrder = async (order: AdminOrder) => {
    const session=adminToken,id=order.id,status=orderStatusDrafts[id]||order.status
    if(!session||!permittedOrderTransitions(order).includes(status)||!order.updatedAt||liveOrdersError||orderSaveBusyId)return
    const draft=orderShippingDrafts[id]
    if(status==="shipped"&&(!draft?.carrier.trim()||!draft?.tracking.trim())){setCommerceMessage("Bu sipariş için kargo firması ve takip numarası gerekli.");return}
    if(!window.confirm(`Sipariş ${order.orderNumber||id} durumunu "${status}" yap?`))return
    setOrderSaveBusyId(id);setCommerceMessage("")
    try{
      const response=await plusAdminRequest(session,"/api/orders/"+encodeURIComponent(id)+"/status","PUT",{
        status,expectedStatus:order.status,expectedUpdatedAt:order.updatedAt,
        ...(status==="shipped"?{carrier:draft.carrier.trim(),trackingNumber:draft.tracking.trim()}:{}),
      })
      verifiedOrderStatusChange(response,order,status)
      setCommerceMessage("Siparişin kaydedilmiş durumu doğrulandı.")
      setOrderStatusDrafts(prev=>{const next={...prev};delete next[id];return next})
      setOrderShippingDrafts(prev=>{const next={...prev};delete next[id];return next})
      setOrderDetailId("")
      await Promise.all([refetchLiveOrders(),refetchDashboard(),refetchSalesAnalytics()])
    }catch(error){if(plusTokenRef.current===session)setCommerceMessage(error instanceof Error?error.message:"Sipariş güncellenemedi.")}
    finally{if(plusTokenRef.current===session)setOrderSaveBusyId("")}
  }
  const confirmCashOnDeliveryPayment = async (order:AdminOrder) => {
    const session=adminToken,id=order.id
    if(!session||!order.canConfirmCashOnDelivery||!order.updatedAt||liveOrdersError||orderSaveBusyId)return
    const orderLabel=order.orderNumber||id
    if(!order.totalAmount||!order.currency||!window.confirm(`${orderLabel} siparişinin ${order.currency} ${formatExactFinanceAmount(order.totalAmount)} kapıda ödeme tutarının tamamını gerçekten tahsil ettin mi? Bu işlem yalnızca tahsilatı kaydeder; para transferi yapmaz.`))return
    setOrderSaveBusyId(id);setCommerceMessage("")
    try{
      const response=await plusAdminRequest(session,"/api/orders/"+encodeURIComponent(id)+"/payment","PUT",{status:"paid",expectedStatus:order.status,expectedPaymentStatus:order.paymentStatus,expectedUpdatedAt:order.updatedAt,expectedAmount:order.totalAmount,expectedCurrency:order.currency,cashCollected:true})
      verifiedCashOnDeliveryConfirmation(response,order)
      setCommerceMessage("Kapıda ödeme tahsilat kaydı doğrulandı.")
      setOrderDetailId("")
      await Promise.all([refetchLiveOrders(),refetchDashboard(),refetchSalesAnalytics(),refetchFinance()])
    }catch(error){if(plusTokenRef.current===session)setCommerceMessage(error instanceof Error?error.message:"Ödeme tahsilatı onaylanamadı.")}
    finally{if(plusTokenRef.current===session)setOrderSaveBusyId("")}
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
      await adminRequest("/api/stores/" + encodeURIComponent(storeEditId), "PUT", {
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
      })
      setStoreMessage("Mağaza ayarları ve satıcı durumu canlı üretim veritabanına kaydedildi.")
      await Promise.all([refetchLiveStores(), refetchDashboard()])
    } catch (error) {
      setStoreMessage(error instanceof Error ? error.message : "Mağaza ayarları kaydedilemedi.")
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
      setAutomationMessage("Otomasyon kaydedildi ve etkinleştirildi.")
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
      setAutomationMessage(flow.isActive ? "Otomasyon duraklatıldı." : "Otomasyon etkinleştirildi.")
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
    if (!categoryName.trim()) {
      setCategoryMessage("Kategori adı gerekli.")
      return
    }
    setCategorySaveBusy(true)
    setCategoryMessage("")
    try {
      const slug = categoryName.trim().toLocaleLowerCase("tr")
        .replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u")
        .replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
      await adminRequest(
        categoryEditId ? "/api/categories/" + encodeURIComponent(categoryEditId) : "/api/categories",
        categoryEditId ? "PUT" : "POST",
        {
          name: categoryName.trim(),
          slug,
          is_active: true,
          description: "",
        },
      )
      setCategoryName("")
      setCategoryEditId("")
      setCategoryMessage(categoryEditId ? "Kategori güncellendi." : "Kategori canlı Popitry kataloğuna eklendi.")
      await Promise.all([refetchLiveCategories(), refetchDashboard()])
    } catch (error) {
      setCategoryMessage(error instanceof Error ? error.message : "Kategori kaydedilemedi.")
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
      await adminRequest("/api/categories/" + encodeURIComponent(id), "DELETE")
      if (categoryEditId === id) {
        setCategoryEditId("")
        setCategoryName("")
      }
      setCategoryMessage("Kategori arşivlendi. Bağlı ürün kayıtları korunuyor.")
      await Promise.all([refetchLiveCategories(), refetchDashboard()])
    } catch (error) {
      setCategoryMessage(error instanceof Error ? error.message : "Kategori arşivlenemedi.")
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
  const updateLiveReturn=async(item:LiveReturn,status:string)=>{
    const session=adminToken,id=item.id
    if(!session||!id||returnActionBusyId||!item.scopeVerified||!item.updatedAt||!item.allowedStatuses.includes(status))return
    const note=(returnNotes[id]||"").trim()
    if(["rejected","refunded","closed"].includes(status)&&!note){setReturnMessage("Bu işlem için çözüm notu gerekli.");return}
    if(status==="refunded"&&!item.refundProofId){setReturnMessage("Doğrulanmış ödeme iadesi kaydı bulunamadı.");return}
    if(!window.confirm(status==="item_received"?"İade ürününü fiziksel olarak teslim aldığınızı onaylıyor musunuz?":status==="refunded"?"Doğrulanmış ödeme iadesini bu talebe işleyeceksiniz; yeni ödeme yapılmaz. Onaylıyor musunuz?":`İade durumunu "${status}" yapmayı onaylıyor musunuz?`))return
    setReturnActionBusyId(id);setReturnMessage("")
    try{
      const result=await plusAdminRequest(session,"/api/returns/"+encodeURIComponent(id),"PUT",{status,expectedStatus:item.status,expectedAt:item.updatedAt,resolutionNote:note,...(status==="refunded"?{refundTransactionId:item.refundProofId}:{})}) as {success?:boolean;data?:LiveReturn}
      const row=result.data
      if(result.success!==true||row?.id!==id||row.status!==status||!row.updatedAt||row.updatedAt===item.updatedAt||!row.scopeVerified||
        status==="refunded"&&row.verifiedRefundId!==item.refundProofId||status==="closed"&&!row.verifiedRefundId)throw new Error("Kaydedilen iade durumu doğrulanamadı.")
      setReturnMessage("İade durumunun kaydedildiği doğrulandı.")
      setReturnNotes(current=>({...current,[id]:""}))
      await refetchLiveReturns()
    }catch(error){if(plusTokenRef.current===session){setReturnMessage(error instanceof Error?error.message:"İade talebi doğrulanamadı.");await refetchLiveReturns()}}
    finally{setReturnActionBusyId("")}
  }
  const updateLiveDispute=async(item:LiveDispute)=>{
    const session=adminToken,id=item.id
    if(!session||!id||disputeActionBusyId||!item.scopeVerified||!item.updatedAt)return
    const status=disputeStatusDrafts[id]||item.status,priority=status==="closed"?item.priority:disputePriorityDrafts[id]||item.priority
    if(!item.allowedStatuses.includes(status))return
    const resolution=["resolved_customer","resolved_seller"].includes(status)?(disputeResolutionDrafts[id]||"").trim():status==="closed"?item.resolution||"":""
    if(["resolved_customer","resolved_seller"].includes(status)&&!resolution){setDisputeMessage("Uyuşmazlığı sonuçlandırmak için çözüm notu gerekli.");return}
    if(!window.confirm(`Uyuşmazlığın "${status}" durumunu ve "${priority}" önceliğini kaydetmek istiyor musunuz?`))return
    setDisputeActionBusyId(id);setDisputeMessage("")
    try{
      const response=await plusAdminRequest(session,"/api/disputes/"+encodeURIComponent(id),"PUT",{status,priority,resolution,expectedStatus:item.status,expectedAt:item.updatedAt}) as {success?:boolean;data?:LiveDispute}
      const row=response.data
      if(response.success!==true||row?.id!==id||row.status!==status||row.priority!==priority||!row.scopeVerified||!row.updatedAt||row.updatedAt===item.updatedAt)throw new Error("Kaydedilen uyuşmazlık durumu doğrulanamadı.")
      setDisputeMessage("Uyuşmazlığın kaydedilen durumu doğrulandı.")
      setDisputeStatusDrafts(current=>{const next={...current};delete next[id];return next})
      setDisputePriorityDrafts(current=>{const next={...current};delete next[id];return next})
      setDisputeResolutionDrafts(current=>{const next={...current};delete next[id];return next})
      await refetchLiveDisputes()
    }catch(error){if(plusTokenRef.current===session){setDisputeMessage(error instanceof Error?error.message:"Uyuşmazlık doğrulanamadı.");await refetchLiveDisputes()}}
    finally{setDisputeActionBusyId("")}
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
      await adminRequest("/api/admin-v2/integrations", "POST", {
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
      setPopiApiKey("")
      setPopiConfigMessage("Popi AI bağlantısı güvenli biçimde kaydedildi. Anahtar sunucuda şifreli saklanır.")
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
      setPopiConfigMessage(result.message || "Bağlantı testi tamamlandı.")
      await refetchIntegrations()
    } catch (error) {
      setPopiConfigMessage(error instanceof Error ? error.message : "Bağlantı testi başarısız.")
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
      setPopiChatMessages((current) => [...current, { role: "assistant", content: result.content }])
    } catch (error) {
      setPopiChatError(error instanceof Error ? error.message : "Popi AI yanıt veremedi.")
    } finally {
      setPopiChatBusy(false)
    }
  }

  const toggleStaff = async (member: StaffMember) => {
    const session=adminToken
    if (!session || staffBusyId || !member.canChangeStatus) return
    let mutation: ReturnType<typeof staffStatusRequest>
    try { mutation=staffStatusRequest(member) }
    catch (_) { setStaffActionMessage("Personel durumu doğrulanamadı; listeyi yenileyin."); return }
    if (!window.confirm(`${member.name || member.email} hesabını ${mutation.action==="activate" ? "yeniden etkinleştirmek" : "dondurmak"} istiyor musun?`)) return
    setStaffBusyId(member.id)
    setStaffActionMessage("")
    try {
      const response = await plusAdminRequest(session,
        `/api/admin-v2/staff/${encodeURIComponent(member.id)}/toggle-active`,
        "POST", mutation,
      )
      const result=readStaffStatusResult(response,member,mutation)
      setStaffActionMessage(result.isActive ? "Personel yeniden etkinleştirildi; eski oturumlar geri açılmadı." :
        `Personel donduruldu. ${result.adminSessionsRevoked+result.commerceSessionsRevoked} oturum kapatıldı.`)
      await Promise.all([refetchTeam(),refetchStaffOverview()])
    } catch (error) {
      if (plusTokenRef.current!==session) return
      setStaffActionMessage(error instanceof Error ? error.message : "Personel durumu doğrulanamadı.")
      await Promise.all([refetchTeam(),refetchStaffOverview()])
    } finally {
      setStaffBusyId("")
    }
  }

  const { data: heroCatalog, isPending: heroCatalogLoading, isError: heroCatalogError, refetch: refetchHeroCatalog } = useQuery({
    queryKey: ["popitry-public-hero-catalog", heroProductPage],
    enabled: Boolean(adminToken && (webShowHero || webShowFeaturedProducts)),
    queryFn: () => readPublicHeroCatalog(PUBLIC_PRODUCTS_URL, heroProductPage),
    retry: false,
    staleTime: 15_000,
  })
  const heroOptions = heroCatalog?.products || []
  const { data: homeCategories, isPending: homeCategoriesLoading, isError: homeCategoriesError, refetch: refetchHomeCategories } = useQuery({
    queryKey: ["popitry-public-home-categories"],
    enabled: Boolean(adminToken && webShowCategories),
    queryFn: () => readPublicHomeCategories(PUBLIC_CATEGORIES_URL),
    retry: false,
    staleTime: 15_000,
  })
  const stats = dashboardError ? undefined : dashboard?.stats
  const displayedProducts = liveProductsError?[]:visibleRecords(liveProducts?.data, "product", includeArchive)
  const productTotalPages=liveProductsError?1:liveProducts?.pagination?.totalPages??1
  useEffect(()=>{if(liveProducts&&!liveProductsError&&productPage>productTotalPages)setProductPage(productTotalPages)},[liveProducts,liveProductsError,productPage,productTotalPages])
  const displayedStores = visibleRecords(liveStores?.data, "store", includeArchive)
  const displayedUsers = visibleRecords(liveUsers?.data, "user", includeArchive)
  const displayedOrders = !liveOrdersError && !liveOrdersLoading ? liveOrders?.data || [] : []
  const selectedOrder=displayedOrders.find(o=>o.id===orderDetailId)
  const displayedReviews = visibleRecords(liveReviews?.data, "review", includeArchive)
  const selectableStores = (liveStores?.data || []).filter(store => mayManageRecord(store) && (visibleRecords([store], "store", false).length > 0 || (productEditId && (store._id || store.id) === productStoreId)))

  return (
    <div className="flex flex-col gap-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">Popitry Yönetim Merkezi</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Canlı mağaza verileri, müşteri ve satıcı siteleri, görsel düzenleyici ve Mercury bağlantısı.
          </Text>
        </div>
        <Button size="small" variant="secondary" onClick={refreshAll} isLoading={dashboardFetching || mercuryHealthFetching}>
          Verileri yenile
        </Button>
      </div>

      <nav aria-label="Popitry yönetim bölümleri" className="sticky top-0 z-10 flex flex-wrap gap-2 rounded-lg border bg-ui-bg-base/95 p-2 backdrop-blur">
        {[
          ["#overview", "Genel Bakış"],
          ["#site-settings", "Site ve Görünüm"],
          ["#products", "Ürünler"],
          ["#orders", "Siparişler"],
          ["#sellers", "Satıcılar"],
          ["#marketing", "Pazarlama"],
          ["#finance", "Finans ve Güvenlik"],
          ["#ai", "Popi AI"],
          ["#apps", "Uygulamalar"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="rounded-md border px-3 py-2 text-xs font-medium text-ui-fg-subtle transition-colors hover:bg-ui-bg-subtle hover:text-ui-fg-base">
            {label}
          </a>
        ))}
        <a href="/popitry/editor" className="rounded-md border border-ui-border-interactive px-3 py-2 text-xs font-medium text-ui-fg-interactive hover:bg-ui-bg-subtle">
          Görsel Düzenleyici
        </a>
      </nav>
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
              <Heading level="h2">Mercury yönetim API'si</Heading>
              <Text size="small" className="text-ui-fg-subtle">Render · Mercury backend · yönetim işlemleri</Text>
            </div>
            {mercuryHealthLoading ? <Badge color="grey">Kontrol ediliyor</Badge>
              : mercuryHealthError ? <Badge color="red">Bağlantı sorunu</Badge>
              : <Badge color="green">Çalışıyor</Badge>}
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {mercuryHealthLoading ? "Mercury API kontrol ediliyor…"
              : mercuryHealthError ? "Mercury API /health yanıt vermedi."
              : `${mercuryHealth?.service || "Mercury API"} · ${mercuryHealth?.status || "ok"} · ${formatDate(mercuryHealth?.timestamp)}`}
          </Text>
          <div><Button size="small" variant="secondary" onClick={() => refetchMercuryHealth()} isLoading={mercuryHealthFetching}>Tekrar kontrol et</Button></div>
        </Container>

      </div>

      <div className="flex flex-col gap-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div id="overview" className="flex flex-col gap-y-1">
            <Heading level="h2">Gerçek mağaza verileri</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Kaynak: popitry-production · Supabase · 60 saniyede bir yenilenir.
            </Text>
          </div>
          {adminToken ? <Badge color="green">Yönetici bağlantısı aktif</Badge> : <Badge color="grey">Bağlantı bekleniyor</Badge>}
        </div>

        {!adminToken ? (
          <Container className="flex flex-col gap-y-3">
            <Text size="small" className="text-ui-fg-subtle">
              Canlı satış, ürün, sipariş, satıcı ve ciro sayılarını görmek için Mercury hesabını mevcut Popitry yönetici hesabına güvenli şekilde bağla.
            </Text>
            <div>
              <Button size="small" onClick={connectPopitry} isLoading={ssoBusy}>
                Popitry yönetici hesabına bağlan
              </Button>
            </div>
          </Container>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Ürün" value={stats ? formatNumber(stats.totalProducts) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Sipariş" value={stats ? formatNumber(stats.totalOrders) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Kayıtlı müşteri" value={stats ? formatNumber(stats.totalCustomers) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Satıcı mağazası" value={stats ? formatNumber(stats.totalStores) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Ödenmiş sipariş" value={!financeError && financeSummary ? formatNumber(financeSummary.paidOrderCount) : "Doğrulanamadı"} loading={financeLoading} hint="Para birimleri finans özetinde ayrı" />
              <StatCard label="Bekleyen sipariş" value={stats ? formatNumber(stats.pendingOrders) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Aktif düşük stoklu ürün" value={stats ? formatNumber(stats.lowStockProducts) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Stoku doğrulanamayan" value={stats ? formatNumber(stats.unknownStockProducts) : "Doğrulanamadı"} loading={dashboardLoading} />
              <StatCard label="Kayıtlı kullanıcı" value={stats ? formatNumber(stats.totalUsers) : "Doğrulanamadı"} loading={dashboardLoading} />
            </div>
            <Container className="flex flex-col gap-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col gap-y-1">
                  <Heading level="h2">Son 30 gün satış analitiği</Heading>
                  <Text size="small" className="text-ui-fg-subtle">UTC günlerine göre bu dönemde oluşturulan siparişler, güncel ödeme durumları ve doğrulanmış para birimleri. İade sonrası net kâr veya ziyaretçi sayısı değildir.</Text>
                </div>
                <Button size="small" variant="secondary" onClick={() => refetchSalesAnalytics()} isLoading={salesAnalyticsFetching}>Yenile</Button>
              </div>
              {salesAnalyticsError ? (
                <Text size="small" className="text-ui-fg-error">
                  {salesAnalyticsErrorValue instanceof Error ? salesAnalyticsErrorValue.message : "Satış analitiği alınamadı."}
                </Text>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <StatCard label="Yeni sipariş" value={salesAnalytics ? formatNumber(salesAnalytics.orderCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="Ödenmiş sipariş" value={salesAnalytics ? formatNumber(salesAnalytics.paidOrderCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="Yeni kullanıcı" value={salesAnalytics ? formatNumber(salesAnalytics.newUserCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="Yeni satıcı" value={salesAnalytics ? formatNumber(salesAnalytics.newSellerCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="İptal edilen" value={salesAnalytics ? formatNumber(salesAnalytics.cancelledOrderCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="Yeni müşteri" value={salesAnalytics ? formatNumber(salesAnalytics.newCustomerCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="Stok uyarısı" value={salesAnalytics ? formatNumber(salesAnalytics.lowStockProductCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                  <StatCard label="Mağaza sayısı" value={salesAnalytics ? formatNumber(salesAnalytics.storeCount) : "Doğrulanamadı"} loading={salesAnalyticsLoading} />
                </div>
              )}
              {!salesAnalyticsLoading && !salesAnalyticsError && salesAnalytics ? (
                <div className="flex flex-col gap-2">
                  <Text size="xsmall" className="text-ui-fg-muted">Brüt ödenmiş sipariş tutarları (iade öncesi). Veri zamanı: {formatDate(salesAnalytics.asOf)}.</Text>
                  {(salesAnalytics.paidOrderUnverifiedCount || salesAnalytics.paidClosedOrderCount || salesAnalytics.unknownStockProductCount || salesAnalytics.unverifiedPaidLineCount)>0 ?
                    <Text size="small" className="text-ui-fg-error">Kontrol gereken: tutarı doğrulanamayan ödeme {salesAnalytics.paidOrderUnverifiedCount}, kapanmış ödenmiş sipariş {salesAnalytics.paidClosedOrderCount}, bilinmeyen stok {salesAnalytics.unknownStockProductCount}, doğrulanamayan sipariş satırı {salesAnalytics.unverifiedPaidLineCount}.</Text> : null}
                  <div className="flex flex-wrap gap-2">
                  {Object.entries(salesAnalytics.salesByCurrency).map(([currency, amount]) => (
                    <Badge key={currency} color="green">{currency}: {formatExactFinanceAmount(amount)}</Badge>
                  ))}
                  {Object.keys(salesAnalytics.salesByCurrency).length === 0 ? (
                    <Text size="small" className="text-ui-fg-subtle">Bu dönemde doğrulanmış ödeme tutarı kaydı yok.</Text>
                  ) : null}
                </div>
                </div>
              ) : null}
            </Container>
            {dashboardError ? (
              <Container className="flex flex-col gap-y-2">
                <Text size="small">{dashboardErrorValue instanceof Error ? dashboardErrorValue.message : "Dashboard verisi alınamadı."}</Text>
                <Button size="small" variant="secondary" onClick={() => refetchDashboard()} isLoading={dashboardFetching}>
                  Tekrar dene
                </Button>
              </Container>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button size="small" variant="secondary" onClick={() => refetchDashboard()} isLoading={dashboardFetching}>Canlı veriyi yenile</Button>
              <Button size="small" variant="danger" onClick={closeEditorSession} isLoading={revokeBusy}>Popitry bağlantısını kapat</Button>
            </div>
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
          <Text size="small" className="text-ui-fg-subtle">Kaynak HTML’nin ana bölümlerini ve ürün seçimlerini ayrı kaydet. Ek widget’lar bağımsız, sürümlü taslak olarak saklanır ve kesin revizyonla yayınlanır. Önizleme kalıcı kayıt değildir.</Text>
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
          <Text size="xsmall" className="text-ui-fg-subtle">{webOrderTouched ? "Yayımlanmamış bölüm/ürün ayarları var." : "Kayıtlı bölüm/ürün ayarları gösteriliyor."} Kampanya içeriği Banner yönetiminden, ürünler gerçek katalogdan gelir.</Text>
          <Text size="small" weight="plus">İsteğe bağlı ek widget’lar</Text>
          {webWidgetOrder.length === 0 ? <Text size="xsmall" className="text-ui-fg-subtle">Ek widget listesi boş.</Text> : null}
          <div className="grid gap-2 lg:grid-cols-2">
            {webWidgetOrder.map((id, index) => (
              <div key={id} draggable={!plusControlDisabled} onDragStart={(event) => { dragWidget.current = id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", id) }}
                onDragOver={(event) => { if (dragWidget.current && !plusControlDisabled) { event.preventDefault(); event.dataTransfer.dropEffect = "move" } }}
                onDrop={(event) => { event.preventDefault(); const source = dragWidget.current; dragWidget.current = null; if (source && source !== id && !plusControlDisabled) { setWebWidgetOrder((current) => moveWidget(current, source, id)); setPlusWidgetTouched(true) } }}
                onDragEnd={() => { dragWidget.current = null }} className="flex items-center justify-between gap-2 rounded-md border p-2">
                <span className="text-sm"><span aria-hidden="true" className="mr-2 cursor-grab">☰</span>{index + 1}. {ORIGINAL_WEB_WIDGETS.find(([key]) => key === id)?.[1] || id}</span>
                <div className="flex gap-1">
                  <Button size="small" variant="secondary" aria-label={id + " yukarı taşı"} disabled={plusControlDisabled || index === 0} onClick={() => { setWebWidgetOrder((current) => moveWidget(current, id, current[index - 1])); setPlusWidgetTouched(true) }}>↑</Button>
                  <Button size="small" variant="secondary" aria-label={id + " aşağı taşı"} disabled={plusControlDisabled || index === webWidgetOrder.length - 1} onClick={() => { setWebWidgetOrder((current) => moveWidget(current, id, current[index + 1])); setPlusWidgetTouched(true) }}>↓</Button>
                  <Button size="small" variant="secondary" disabled={plusControlDisabled} onClick={() => { setWebWidgetOrder((current) => current.filter((key) => key !== id)); setPlusWidgetTouched(true) }}>Gizle</Button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {ORIGINAL_WEB_WIDGETS.filter(([id]) => !webWidgetOrder.includes(id)).map(([id, label]) => (
              <Button key={id} size="small" variant="secondary" disabled={plusControlDisabled} onClick={() => { setWebWidgetOrder((current) => [...current, id]); setPlusWidgetTouched(true) }}>+ {label}</Button>
            ))}
            <Button size="small" variant="secondary" disabled={plusControlDisabled} onClick={() => { setWebWidgetOrder([]); setPlusWidgetTouched(true) }}>Ek widget listesini temizle</Button>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <Text size="xsmall" className="text-ui-fg-subtle">{plusPage ? (plusPage.status==="EMPTY" ? "Henüz ayrı Plus yayını yok; önceki ayar sırası korunuyor." : "Revizyon " + plusPage.revision + " · " + (plusPage.status==="DRAFT" ? "Sunucuda taslak" : "Yayınlanmış")) : "Plus revizyonu yüklenmedi. Eski ayar üzerinden yayın yapılamaz."} {plusWidgetTouched ? " Yerel değişiklik var." : ""}</Text>
            <Button size="small" onClick={savePlusWidgets} isLoading={plusWidgetBusy} disabled={plusControlDisabled || (!plusWidgetTouched && plusPage?.status!=="DRAFT")}>Ek widget revizyonunu yayınla</Button>
            <Button size="small" variant="secondary" disabled={!adminToken || plusWidgetBusy} onClick={reloadPlusWidgets}>Sunucudan yenile</Button>
          </div>
          {plusLayoutQuery.isError && !plusPage ? <Text size="xsmall" className="text-ui-fg-error">Plus revizyon API’si okunamadı. Yayın devre dışı.</Text> : null}
          {plusWidgetMessage ? <Text size="xsmall" className="text-ui-fg-subtle">{plusWidgetMessage}</Text> : null}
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
          <div className="flex items-center flex-wrap gap-2">
            <Button size="small" onClick={saveWebLayout} isLoading={webLayoutBusy} disabled={!webOrderTouched || webLayoutBusy || siteSettingsLoading || siteSettingsError || !siteSettings?.settings || !adminToken}>
              Bölüm ve ürün ayarlarını yayınla
            </Button>
            <Button size="small" variant="secondary" onClick={discardWebLayout} disabled={!webOrderTouched || webLayoutBusy}>Bölüm değişikliklerini iptal et</Button>
            <Button size="small" variant="secondary" disabled={webLayoutBusy} onClick={() => { setWebShowHero(true); setUseCmsHeroImageLink(false); setWebShowFeaturedProducts(true); setWebShowCategories(true); setWebShowRecentProducts(true); setWebHeroProductId(""); setWebHeroSideProductId(""); setFeaturedProductIds([]); setHomeCategoryIds([]); setWebOrderTouched(true) }}>Kaynak bölüm ayarlarına dön</Button>
            {webLayoutMessage ? <Text size="small" className="text-ui-fg-subtle">{webLayoutMessage}</Text> : null}
          </div>
        </div>
        <div className="flex flex-col gap-y-1">
          <Text size="small" weight="plus">Site açıklaması</Text>
          <textarea value={siteDescription} onChange={(event) => setSiteDescription(event.target.value)} maxLength={4000} rows={2}
            className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2 outline-none" />
        </div>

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

        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Heading level="h3">Mobil uygulama açılış ekranı ayarları</Heading>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={splashEnabled} onChange={(event) => setSplashEnabled(event.target.checked)} />
              Açılış ekranını etkinleştir
            </label>
          </div>
          <Text size="small" className="text-ui-fg-subtle">Bu ayarlar mobil uygulama yapılandırmasına kaydedilir; mevcut web mağazası açılış ekranını kullanmaz. Mobil istemcide gösterim ayrıca doğrulanmalıdır.</Text>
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
          <Text size="xsmall" className="text-ui-fg-muted">KDV oranını satışa başlamadan önce mali müşavirinle doğrula. Bu alanlar Türkiye varsayılan vergi kuralını ve standart kargoyu düzenler; özel ürün grupları için ayrı vergi kuralları gerekebilir.</Text>
          {logisticsSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{logisticsSaveMessage}</Text> : null}
          <div className="flex justify-end"><Button size="small" onClick={saveLogisticsSettings} isLoading={logisticsSaveBusy} disabled={siteSettingsLoading || !siteSettings}>Kargo ve vergi ayarlarını kaydet</Button></div>
        </div>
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
        <div className="flex flex-wrap items-center gap-3">
          <Button size="small" onClick={saveSiteControls} isLoading={siteSaveBusy} disabled={siteSettingsLoading || siteSettingsError || !siteSettings?.settings || !adminToken}>
            Site ayarlarını kaydet
          </Button>
          <Button size="small" variant="secondary" onClick={() => refetchSiteSettings()}>
            Kayıtlı ayarları yeniden yükle
          </Button>
          {siteSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{siteSaveMessage}</Text> : null}
        </div>
      </Container>

      <Container className="flex flex-col gap-y-4">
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

      <div className="flex flex-col gap-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div id="products" className="flex flex-col gap-y-1">
            <Heading level="h2">Canlı ürün kataloğu</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Bu liste doğrudan Popitry üretim Supabase kataloğundan okunur. Yeni ürün ekleme, güncelleme ve arşivleme işlemleri aynı canlı veriye yazılır.
            </Text>
          </div>
          <Button size="small" onClick={() => openProductForm()}>Yeni ürün ekle</Button>
        </div>
        {liveProductsError ? <Text size="small" className="text-ui-fg-error">Popitry ürün API'si yanıt vermedi.</Text> : null}
        {liveProductsLoading ? <Skeleton className="h-20 w-full" /> : (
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
            {!displayedProducts.length&&!liveProductsError ? <Text size="small" className="text-ui-fg-subtle">Ürün kaydı bulunamadı.</Text> : null}
            {!liveProductsError&&liveProducts?<div className="flex flex-wrap items-center justify-between gap-2">
              <Text size="xsmall" className="text-ui-fg-muted">{displayedProducts.length} görünen · Toplam {liveProducts.total} · Sayfa {productPage}/{productTotalPages}</Text>
              <div className="flex gap-2"><Button size="small" variant="secondary" disabled={productPage<=1||liveProductsLoading} onClick={()=>setProductPage(p=>p-1)}>Önceki</Button><Button size="small" variant="secondary" disabled={productPage>=productTotalPages||liveProductsLoading} onClick={()=>setProductPage(p=>p+1)}>Sonraki</Button></div>
            </div>:null}
          </div>
        )}
        {productMessage ? <Text size="small" className="text-ui-fg-subtle">{productMessage}</Text> : null}
        {productDialogOpen ? (
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between">
              <Heading level="h2">{productEditId ? "Ürünü düzenle" : "Yeni Popitry ürünü"}</Heading>
              <div className="flex gap-2">
                {!productEditId&&productCreateKeyRef.current?<Button size="small" variant="secondary" disabled={productSaveBusy} onClick={()=>{if(window.confirm("Önceki ürün isteğinin sonucunu katalogdan kontrol ettiniz mi? Yeni bir kayıt isteği başlatılsın mı?")){clearProductKey();setProductMessage("Yeni ürün isteği hazırlanabilir.")}}}>Yeni istek</Button>:null}
                <Button size="small" variant="secondary" onClick={() => setProductDialogOpen(false)}>Kapat</Button>
              </div>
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
                  {liveCategories?.data?.map((category) => <option key={category._id || category.id} value={category._id || category.id}>{category.name}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-y-1">
                <Text size="small" weight="plus">Mağaza / satıcı</Text>
                <select disabled={Boolean(productEditId)} value={productStoreId} onChange={(event) => setProductStoreId(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                  <option value="">Mağaza seç</option>
                  {selectableStores.map((store) => <option key={store._id || store.id} value={store._id || store.id}>{store.name} · {store.status || "durum yok"}</option>)}
                </select>
                {liveStoresLoading ? <Text size="xsmall" className="text-ui-fg-muted">Mağazalar yükleniyor…</Text> : null}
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
                      : mediaAssets?.data?.length ? mediaAssets.data.map((asset) => (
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

      <div className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div id="orders" className="flex flex-col gap-y-1">
            <Heading level="h2">Canlı siparişler</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Popitry üretim siparişleri. Kargoya verme işlemi taşıyıcı ve takip numarası olmadan kabul edilmez.
            </Text>
          </div>
          <Button size="small" variant="secondary" onClick={() => refetchLiveOrders()}>Yenile</Button>
        </div>
        {liveOrdersError ? <Text size="small" className="text-ui-fg-error">Sipariş kayıtları doğrulanamadı; eski veya tahmini kayıtlar gösterilmiyor.</Text> : null}
        <div className="rounded-lg border p-3 flex flex-col gap-y-3">
          <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();clearOrderDrafts();setOrderPage(1);setOrderAppliedSearch(orderSearch.trim())}}>
            <label className="flex flex-col gap-1"><Text size="xsmall">Sipariş numarası veya kimliği</Text><input type="search" value={orderSearch} onChange={e=>setOrderSearch(e.target.value)} maxLength={120} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2" /></label>
            <label className="flex flex-col gap-1"><Text size="xsmall">Sipariş durumu</Text><select value={orderFilter} onChange={e=>{clearOrderDrafts();setOrderPage(1);setOrderFilter(e.target.value)}} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border px-3 py-2">{ORDER_FILTERS.map(value=><option key={value} value={value}>{value||"Tüm durumlar"}</option>)}</select></label>
            <Button size="small" variant="secondary" type="submit">Ara</Button>
          </form>
          {liveOrdersLoading ? <Skeleton className="h-20 w-full" /> : !liveOrdersError&&liveOrders ? (
            <div className="flex flex-col gap-y-3">
              <Text size="xsmall" className="text-ui-fg-muted">{liveOrders.total.toLocaleString("tr-TR")} doğrulanmış sipariş · sayfa {liveOrders.page}/{liveOrders.totalPages}</Text>
              {displayedOrders.map(order=>{
                const id=order.id,transitions=permittedOrderTransitions(order),draft=orderStatusDrafts[id]||order.status,shipping=orderShippingDrafts[id]||{carrier:"",tracking:""}
                return <div key={id} className="flex flex-col gap-2 border-b pb-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <Text size="small" weight="plus">{order.orderNumber||id}</Text>
                      <Text size="xsmall" className="text-ui-fg-subtle">{order.totalAmount!==null&&order.currency!==null?order.currency+": "+formatExactFinanceAmount(order.totalAmount):"Tutar doğrulanamadı"} · {order.itemCount} kalem · {order.sellerCount} satıcı · {order.shipmentCount} kargo</Text>
                      <Text size="xsmall" className="text-ui-fg-muted">Ödeme: {order.paymentStatus||"bilinmiyor"} · Sipariş: {order.status}</Text>
                      {(order.unknownSellerLineCount||order.unknownStoreLineCount)>0?<Text size="xsmall" className="text-ui-fg-error">Satıcı veya mağaza bağlantısı eksik; durum değişikliği kapalı.</Text>:null}
                      {order.sellerCount>1||order.storeCount>1?<Text size="xsmall" className="text-ui-fg-muted">Çok satıcılı/mağazalı sipariş. Kalem bazlı satıcı akışını kullan.</Text>:null}
                    </div>
                    <Button size="small" variant="secondary" onClick={()=>setOrderDetailId(id)}>Ayrıntı</Button>
                    {transitions.length>0?<><select aria-label="Sipariş durumu" disabled={Boolean(orderSaveBusyId)} value={draft} onChange={e=>setOrderStatusDrafts(prev=>({...prev,[id]:e.target.value}))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-2">
                      <option value={order.status}>{order.status}</option>{transitions.map(status=><option key={status} value={status}>{status}</option>)}
                    </select><Button size="small" variant="secondary" disabled={!transitions.includes(draft)||Boolean(orderSaveBusyId)} isLoading={orderSaveBusyId===id} onClick={()=>updateLiveOrder(order)}>Durumu kaydet</Button></>:null}
                    {order.canConfirmCashOnDelivery?<Button size="small" variant="secondary" disabled={Boolean(orderSaveBusyId)} isLoading={orderSaveBusyId===id} onClick={()=>confirmCashOnDeliveryPayment(order)}>Ödeme tahsil edildi</Button>:null}
                  </div>
                  {draft==="shipped"&&transitions.includes("shipped")?<div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    <label className="flex flex-col gap-1"><Text size="xsmall">Bu siparişin kargo firması</Text><input value={shipping.carrier} onChange={e=>setOrderShippingDrafts(prev=>({...prev,[id]:{...shipping,carrier:e.target.value}}))} maxLength={120} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3"/></label>
                    <label className="flex flex-col gap-1"><Text size="xsmall">Bu siparişin takip numarası</Text><input value={shipping.tracking} onChange={e=>setOrderShippingDrafts(prev=>({...prev,[id]:{...shipping,tracking:e.target.value}}))} maxLength={120} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3"/></label>
                  </div>:null}
                </div>
              })}
              {!displayedOrders.length ? <Text size="small" className="text-ui-fg-subtle">{liveOrders.total===0?"Bu filtreyle eşleşen sipariş yok.":"Bu sayfada kayıt kalmamış; önceki sayfaya dön."}</Text> : null}
              <div className="flex justify-between gap-2"><Button size="small" variant="secondary" disabled={orderPage<=1} onClick={()=>{clearOrderDrafts();setOrderPage(prev=>prev-1)}}>Önceki</Button><Button size="small" variant="secondary" disabled={orderPage>=liveOrders.totalPages||orderPage>=100000} onClick={()=>{clearOrderDrafts();setOrderPage(prev=>prev+1)}}>Sonraki</Button></div>
              {adminToken&&selectedOrder?<PopitryOrderDetails key={adminToken+":"+selectedOrder.id+":"+selectedOrder.updatedAt} session={adminToken} order={selectedOrder} request={plusAdminRequest} close={()=>setOrderDetailId("")}/>:null}
            </div>
          ):null}
          {commerceMessage ? <Text size="small" className="text-ui-fg-subtle">{commerceMessage}</Text> : null}
        </div>
      </div>

      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div id="sellers" className="flex flex-col gap-y-1">
            <Heading level="h2">Kullanıcı ve satıcı hesapları</Heading>
            <Text size="small" className="text-ui-fg-subtle">Gerçek kullanıcı hesaplarını ve satıcı başvurularını yönet.</Text>
          </div>
          <Button size="small" variant="secondary" onClick={() => refetchLiveUsers()}>Yenile</Button>
        </div>
        <div className="rounded-lg border p-3 flex flex-col gap-y-2">
          <Text size="small" weight="plus">Yeni satıcı hesabı oluştur</Text>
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
        </div>
        <div className="flex flex-wrap gap-2">
          <input value={userSearch} onChange={(event) => setUserSearch(event.target.value)} maxLength={100} placeholder="Ad veya e-posta ara" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 min-w-[220px] flex-1 rounded-md border px-3 outline-none" />
          <select value={userRoleFilter} onChange={(event) => setUserRoleFilter(event.target.value)} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3">
            <option value="all">Tüm hesaplar</option><option value="customer">Müşteriler</option><option value="seller">Satıcılar</option>
          </select>
        </div>
        {userMessage ? <Text size="small" className="text-ui-fg-subtle">{userMessage}</Text> : null}
        {liveUsersLoading ? <Skeleton className="h-20 w-full" /> : (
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

      <Container className="flex flex-col gap-y-3">
        <Heading level="h2">Satıcı mağazaları ve vitrin tasarımı</Heading>
        <Text size="small" className="text-ui-fg-subtle">Mağaza durumu, komisyon oranı, logo/kapak ve vitrin renkleri gerçek mağaza kaydına yazılır. Satıcı durumu da API tarafından eşitlenir.</Text>
        {liveStoresLoading ? <Skeleton className="h-8 w-full" /> : (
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
            <Text size="xsmall" className="text-ui-fg-muted">{displayedStores.length} görünen · API toplamı: {liveStores?.total ?? "—"} · ilk 100 kayıt içinden</Text>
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

      <Container id="marketing" className="flex flex-col gap-y-3">
        <Heading level="h2">Kategori yönetimi</Heading>
        <Text size="small" className="text-ui-fg-subtle">Kategori listesi canlı üretim tablosundan gelir; yeni kategoriler müşteri kataloğuna kaydedilir.</Text>
        <div className="flex flex-wrap gap-2">
          <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={120} placeholder={categoryEditId ? "Kategori adını düzenle" : "Yeni kategori adı"} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 min-w-[240px] rounded-md border px-3 outline-none" />
          <Button size="small" onClick={saveLiveCategory} isLoading={categorySaveBusy}>{categoryEditId ? "Değişiklikleri kaydet" : "Kategori ekle"}</Button>
          {categoryEditId ? <Button size="small" variant="secondary" onClick={() => { setCategoryEditId(""); setCategoryName(""); }}>Vazgeç</Button> : null}
        </div>
        {categoryMessage ? <Text size="small" className="text-ui-fg-subtle">{categoryMessage}</Text> : null}
        {liveCategoriesLoading ? <Skeleton className="h-8 w-full" /> : (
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
          </div>
        )}
      </Container>

      <Container className="flex flex-col gap-y-3">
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
        {liveBannersLoading ? <Skeleton className="h-8 w-full" /> : (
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

      <Container className="flex flex-col gap-y-3">
        <Heading level="h2">Yorum moderasyonu ve kuponlar</Heading>
        <Text size="small" className="text-ui-fg-subtle">Yorumları yayınla veya gizle; indirim kuponlarını gerçek üretim tablosunda oluştur ve gerektiğinde pasifleştir.</Text>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">Ürün yorumları</Heading>
              <Badge color="grey">{displayedReviews.length} görünen · API toplamı: {liveReviews?.total ?? "—"}</Badge>
            </div>
            {reviewMessage ? <Text size="small" className="text-ui-fg-subtle">{reviewMessage}</Text> : null}
            {liveReviewsLoading ? <Skeleton className="h-10 w-full" /> : (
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
            {liveCouponsLoading ? <Skeleton className="h-10 w-full" /> : (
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

      <Container className="flex flex-col gap-y-3">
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
            {liveNotificationsLoading ? <Skeleton className="h-10 w-full" /> : (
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

      <Container className="flex flex-col gap-y-3">
        <Heading level="h2">İade ve uyuşmazlık yönetimi</Heading>
        <Text size="small" className="text-ui-fg-subtle">İade akışını durum geçişleriyle yönet. Gerçek ödeme sağlayıcısında iade yapılmadan siparişi “iade edildi” olarak işaretleme.</Text>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">İade talepleri</Heading>
              <Badge color="grey">{liveReturnsError||!liveReturns?"Doğrulanamadı":formatNumber(liveReturns.total)+" kayıt"}</Badge>
            </div>
            {returnMessage ? <Text size="small" className="text-ui-fg-subtle">{returnMessage}</Text> : null}
            {liveReturnsError?<Text size="small" className="text-ui-fg-error">İade kayıtları doğrulanamadı.</Text>:liveReturnsLoading ? <Skeleton className="h-10 w-full" /> : (
              <div className="flex flex-col gap-y-2">
                {(liveReturns?.data || []).map((item) => {
                  const id = item.id || item._id || ""
                  const labels:Record<string,string>={approved:"Onayla",rejected:"Reddet",item_received:"Ürün teslim alındı",refunded:"Doğrulanmış iadeyi kaydet",closed:"Kapat"}
                  const actions=item.allowedStatuses.map(status=>({status,label:labels[status]||status}))
                  return (
                    <div key={id} className="flex flex-col gap-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Text size="small" weight="plus">Sipariş: {item.orderId || "—"}</Text>
                        <Badge color={item.status === "refunded" ? "green" : "grey"}>{item.status}</Badge>
                      </div>
                      <Text size="small">{item.reason || "İade nedeni belirtilmemiş."}</Text>
                      <Text size="xsmall" className="text-ui-fg-muted">Talep tutarı: {formatExactFinanceAmount(item.requestedAmount)} {item.currency} · {formatDate(item.requestedAt)}</Text>
                      {!item.scopeVerified?<Text size="xsmall" className="text-ui-fg-error">Sipariş bağlantısı doğrulanamadı; salt okunur.</Text>:null}
                      {item.status==="item_received"&&!item.refundProofId?<Text size="xsmall" className="text-ui-fg-muted">Doğrulanmış aynı tutarlı kart iadesi bekleniyor.</Text>:null}
                      {item.refundProofId?<Text size="xsmall" className="text-ui-fg-subtle">Doğrulanmış iade kanıtı bulundu.</Text>:null}
                      {item.verifiedRefundId?<Text size="xsmall" className="text-ui-fg-subtle">Kayda bağlı doğrulanmış ödeme iadesi.</Text>:null}
                      {item.resolutionNote?<Text size="xsmall" className="text-ui-fg-subtle">{item.resolutionNote}</Text>:null}
                      {actions.length>0?<textarea value={returnNotes[id]||""} onChange={e=>setReturnNotes(current=>({...current,[id]:e.target.value}))} maxLength={2000} rows={2} placeholder="Çözüm notu (reddet, iade, kapat için zorunlu)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border p-3 outline-none"/>:null}
                      <div className="flex flex-wrap gap-2">
                        {actions.map((action) => (
                          <Button key={action.status} size="small" variant={action.status === "rejected" ? "danger" : "secondary"} disabled={Boolean(returnActionBusyId)} isLoading={returnActionBusyId === id} onClick={() => updateLiveReturn(item, action.status)}>{action.label}</Button>
                        ))}
                        {!actions.length ? <Text size="xsmall" className="text-ui-fg-muted">Şu anda doğrulanmış başka işlem yok.</Text> : null}
                      </div>
                    </div>
                  )
                })}
                {!liveReturns?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Bu sayfada iade talebi yok.</Text> : null}
                {liveReturns?<div className="flex items-center justify-between gap-2"><Text size="xsmall">Sayfa {returnPage}/{liveReturns.pagination?.totalPages??1}</Text><div className="flex gap-2"><Button size="small" disabled={returnPage<=1} onClick={()=>setReturnPage(p=>p-1)}>Önceki</Button><Button size="small" disabled={returnPage>=(liveReturns.pagination?.totalPages??1)} onClick={()=>setReturnPage(p=>p+1)}>Sonraki</Button></div></div>:null}
              </div>
            )}
          </Container>
          <Container className="flex flex-col gap-y-3">
            <div className="flex items-center justify-between gap-2">
              <Heading level="h3">Uyuşmazlıklar</Heading>
              <Badge color="grey">{liveDisputesError||!liveDisputes?"Doğrulanamadı":formatNumber(liveDisputes.total)+" kayıt"}</Badge>
            </div>
            {disputeMessage ? <Text size="small" className="text-ui-fg-subtle">{disputeMessage}</Text> : null}
            {liveDisputesError?<Text size="small" className="text-ui-fg-error">Uyuşmazlık kayıtları doğrulanamadı.</Text>:liveDisputesLoading ? <Skeleton className="h-10 w-full" /> : (
              <div className="flex flex-col gap-y-2">
                {(liveDisputes?.data || []).map((item) => {
                  const id = item.id || item._id || ""
                  const currentStatus = disputeStatusDrafts[id] || item.status
                  const disputeLabels:Record<string,string>={open:"Açık",under_review:"İncelemede",awaiting_customer:"Müşteri bekleniyor",awaiting_seller:"Satıcı bekleniyor",resolved_customer:"Müşteri lehine çözüldü",resolved_seller:"Satıcı lehine çözüldü",closed:"Kapalı"}
                  return (
                    <div key={id} className="flex flex-col gap-2 rounded-md border p-3">
                      <Text size="small" weight="plus">{item.subject || "Uyuşmazlık"} · {item.orderId || "Sipariş yok"}</Text>
                      <Text size="small">{item.description || item.category || "Açıklama yok."}</Text>
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <select disabled={!item.scopeVerified||!item.allowedStatuses.length} value={currentStatus} onChange={(event) => setDisputeStatusDrafts((current) => ({ ...current, [id]: event.target.value }))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                          {!item.allowedStatuses.includes(item.status)?<option value={item.status} disabled>{disputeLabels[item.status]||item.status}</option>:null}
                          {item.allowedStatuses.map(status=><option key={status} value={status}>{disputeLabels[status]||status}</option>)}
                        </select>
                        <select disabled={!item.scopeVerified||!item.allowedStatuses.length||currentStatus==="closed"} value={currentStatus==="closed"?item.priority:disputePriorityDrafts[id] || item.priority || "normal"} onChange={(event) => setDisputePriorityDrafts((current) => ({ ...current, [id]: event.target.value }))} className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none">
                          <option value="low">Düşük öncelik</option>
                          <option value="normal">Normal</option>
                          <option value="high">Yüksek</option>
                          <option value="urgent">Acil</option>
                        </select>
                      </div>
                      {["resolved_customer", "resolved_seller"].includes(currentStatus)&&item.allowedStatuses.includes(currentStatus) ? (
                        <textarea value={disputeResolutionDrafts[id] ?? ""} onChange={(event) => setDisputeResolutionDrafts((current) => ({ ...current, [id]: event.target.value }))} maxLength={4000} rows={2} placeholder="Çözüm notu (zorunlu)" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base rounded-md border p-3 outline-none" />
                      ) : null}
                      <Button size="small" variant="secondary" disabled={Boolean(disputeActionBusyId)||!item.scopeVerified||!item.allowedStatuses.includes(currentStatus)} isLoading={disputeActionBusyId === id} onClick={() => updateLiveDispute(item)}>Uyuşmazlığı kaydet</Button>
                    </div>
                  )
                })}
                {!liveDisputes?.data?.length ? <Text size="small" className="text-ui-fg-subtle">Bu sayfada uyuşmazlık kaydı yok.</Text> : null}
                {liveDisputes?<div className="flex items-center justify-between gap-2"><Text size="xsmall">Sayfa {disputePage}/{liveDisputes.pagination?.totalPages??1}</Text><div className="flex gap-2"><Button size="small" disabled={disputePage<=1} onClick={()=>setDisputePage(p=>p-1)}>Önceki</Button><Button size="small" disabled={disputePage>=(liveDisputes.pagination?.totalPages??1)} onClick={()=>setDisputePage(p=>p+1)}>Sonraki</Button></div></div>:null}
              </div>
            )}
          </Container>
        </div>
      </Container>

      <div className="flex flex-col gap-y-3">
        <div id="finance" className="flex flex-col gap-y-1">
          <Heading level="h2">Finans, güvenlik ve ekip</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Canlı üretim API'sinden gelen yönetici verileri. Ziyaretçi trafiği henüz ayrı bir ölçüm kaynağı olarak kurulmadı.
          </Text>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Container className="flex flex-col gap-y-2">
            <Heading level="h2">Finans özeti</Heading>
            {financeError ? <Text size="small" className="text-ui-fg-error">Finans özeti doğrulanamadı; tutar veya kayıt sayısı gösterilmiyor.</Text> : null}
            {financeLoading ? <Skeleton className="h-24" /> : null}
            {!financeError && financeSummary ? <>
              <StatCard label="Ödenen sipariş" value={formatNumber(financeSummary.paidOrderCount)} loading={false} />
              <StatCard label="Finans kayıtları" value={formatNumber(financeSummary.financeRecordCount)} loading={false} />
              <StatCard label="Muhasebe kayıtları" value={formatNumber(financeSummary.ledgerEntryCount)} loading={false} />
              <StatCard label="Ödeme talepleri" value={formatNumber(financeSummary.payoutRequestCount)} loading={false} />
              <StatCard label="Bekleyen satıcı ödemeleri" value={formatNumber(financeSummary.pendingPayoutCount)} loading={false} />
              <StatCard label="Tamamlanan iadeler" value={formatNumber(financeSummary.succeededRefundCount)} loading={false} />
              <StatCard label="Bekleyen iadeler" value={formatNumber(financeSummary.pendingRefundCount)} loading={false} />
              {([
                ["Ödenmiş sipariş tutarı (iade öncesi)", financeSummary.orderRevenueByCurrency],
                ["Kayıtlı finans brüt tutarı", financeSummary.financeGrossByCurrency],
                ["Kayıtlı komisyon", financeSummary.commissionsByCurrency],
                ["Kayıtlı satıcı neti", financeSummary.sellerNetByCurrency],
                ["Bekleyen satıcı ödemesi", financeSummary.pendingPayoutByCurrency],
                ["Ödenmiş satıcı ödemesi", financeSummary.paidPayoutByCurrency],
                ["Doğrulanmış tamamlanan iade", financeSummary.succeededRefundByCurrency],
              ] as const).map(([label, amounts]) => <div key={label} className="flex flex-col gap-1 border-t pt-2">
                <Text size="xsmall" weight="plus">{label}</Text>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(amounts).map(([currency,value]) => <Badge key={currency} color="grey">{currency}: {formatExactFinanceAmount(value)}</Badge>)}
                  {!Object.keys(amounts).length ? <Text size="xsmall" className="text-ui-fg-muted">Doğrulanmış tutar kaydı yok.</Text> : null}
                </div>
              </div>)}
              {(financeSummary.paidOrderUnverifiedCount || financeSummary.paidClosedOrderCount || financeSummary.financeUnverifiedCount || financeSummary.payoutUnverifiedCount || financeSummary.refundUnverifiedCount) > 0 ?
                <Text size="small" className="text-ui-fg-error">Kontrol gereken kayıtlar: ödenmiş sipariş {financeSummary.paidOrderUnverifiedCount}, kapanmış ödenmiş sipariş {financeSummary.paidClosedOrderCount}, finans {financeSummary.financeUnverifiedCount}, satıcı ödemesi {financeSummary.payoutUnverifiedCount}, iade {financeSummary.refundUnverifiedCount}. Doğrulanamayan tutarlar toplama eklenmedi.</Text> : null}
              <Text size="xsmall" className="text-ui-fg-muted">Para birimleri ayrı; kayıtlı tutarlar net kâr veya banka bakiyesi değildir. Veri zamanı: {formatDate(financeSummary.asOf)}</Text>
            </> : null}
          </Container>

          <Container className="flex flex-col gap-y-2">
            <Heading level="h2">Güvenlik merkezi</Heading>
            {securityError ? <Text size="small" className="text-ui-fg-error">Güvenlik verileri alınamadı.</Text> : null}
            <StatCard label="Aktif yönetici oturumu" value={!securityError && securityStats ? formatNumber(securityStats.activeSessions) : "Doğrulanamadı"} loading={securityLoading} />
            <StatCard label="Denetim kaydı" value={!securityError && securityStats ? formatNumber(securityStats.totalAuditLogs) : "Doğrulanamadı"} loading={securityLoading} />
            <StatCard label="Engellenen IP" value={!securityError && securityStats ? formatNumber(securityStats.blockedIpCount) : "Doğrulanamadı"} loading={securityLoading} />
            <StatCard label="Aktif giriş kilidi penceresi" value={!securityError && securityStats ? formatNumber(securityStats.securityEvents) : "Doğrulanamadı"} loading={securityLoading} />
            {!securityError && securityStats ? <>
              <StatCard label="Süresi geçen engel işareti" value={formatNumber(securityStats.expiredBlockCount)} loading={false} />
              <StatCard label="Geçersiz açık oturum kaydı" value={formatNumber(securityStats.unusableUnrevokedSessions)} loading={false} />
              <Text size="xsmall" className="text-ui-fg-muted">Aktif giriş kilidi, saldırı veya olay sayısı değildir. Veri zamanı: {formatDate(securityStats.asOf)}.</Text>
            </> : null}
            <Text size="xsmall" className="text-ui-fg-muted">Güvenlik puanı mevcut API tarafından hesaplanmadığı için gösterilmiyor.</Text>
          </Container>

          <Container className="flex flex-col gap-y-2">
            <Heading level="h2">Yönetici ve personel</Heading>
            {teamError ? <Text size="small" className="text-ui-fg-error">Ekip listesi alınamadı.</Text> : null}
            <StatCard label="Toplam yönetici/personel" value={!staffOverviewError&&staffOverview ? formatNumber(staffOverview.totalStaff) : "Doğrulanamadı"} loading={staffOverviewLoading} />
            <StatCard label="Aktif personel" value={!staffOverviewError&&staffOverview ? formatNumber(staffOverview.activeStaff) : "Doğrulanamadı"} loading={staffOverviewLoading} />
            {!staffOverviewError&&staffOverview ? <Text size="xsmall" className="text-ui-fg-muted">Etkin olmayan: {formatNumber(staffOverview.inactiveStaff)} · Yasaklı: {formatNumber(staffOverview.bannedStaff)} · {formatDate(staffOverview.asOf)}</Text> : null}
            {staffOverviewError ? <Text size="small" className="text-ui-fg-error">Tam ekip sayıları doğrulanamadı.</Text> : null}
            <Text size="xsmall" className="text-ui-fg-subtle">Son 5 ekip kaydı (önizleme)</Text>
            <div className="flex flex-col gap-y-2">
              {!teamError && !teamLoading && team?.data.slice(0, 5).map((member) => (
                <div key={member.id} className="flex items-center justify-between gap-2 border-b pb-2">
                  <div className="flex min-w-0 flex-col">
                    <Text size="small" weight="plus">{member.name || member.email}</Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">{member.role} · {member.email}</Text>
                  </div>
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={!member.canChangeStatus || Boolean(staffBusyId)}
                    isLoading={staffBusyId === member.id}
                    onClick={() => toggleStaff(member)}
                  >
                    {!member.effectiveActive ? "Aç" : "Dondur"}
                  </Button>
                </div>
              ))}
            </div>
            {staffActionMessage ? <Text size="xsmall" className="text-ui-fg-subtle">{staffActionMessage}</Text> : null}
          </Container>
        </div>
        {adminToken ? <PopitryFinanceRecords key={adminToken} session={adminToken} request={plusAdminRequest} /> : null}
      </div>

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
            : popiIntegration?.enabled ? <Badge color="green">Popi AI etkin</Badge>
            : <Badge color="grey">AI sağlayıcısı bekleniyor</Badge>}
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
          {popiIntegration?.last_test_status ? (
            <Badge color={popiIntegration.last_test_status === "ok" ? "green" : "red"}>
              Son test: {popiIntegration.last_test_status}
            </Badge>
          ) : null}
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

      <Container className="flex flex-col gap-y-3">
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
            <Text size="xsmall" className="text-ui-fg-muted">Akış Supabase'e etkin ayar olarak kaydedilir. Yalnızca seçilen bağlı olay gerçekleştiğinde tetiklenir.</Text>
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
          Harici FlutterCanvas ayrı bir servistir ve son kontrolde yanıt vermedi. Mevcut web ana sayfa widget’larını ve görünüm ayarlarını Mercury içindeki editörden düzenleyip kalıcı olarak kaydedebilirsin. Harici servis çalışmadıkça Flutter ekranlarını düzenlemek mümkün değil.
        </Text>
        <div className="flex flex-wrap gap-2">
          <Button size="small" asChild><a href="#web-widget-editor">Mercury web widget editörünü aç</a></Button>
          <Button size="small" variant="secondary" asChild><a href={CANVAS_URL} target="_blank" rel="noopener noreferrer">Harici FlutterCanvas durumunu kontrol et</a></Button>
        </div>
      </Container>

      <Container className="flex flex-col gap-y-2">
        <Heading level="h2">Veri kaynağı ve yönetim kapsamı</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Bu merkezdeki ürün, sipariş, mağaza, kategori, banner, satış ve finans kayıtları Popitry üretim Supabase veritabanından okunur. Eski Mercury örnek veritabanının kayıtları Popitry müşteri verisi olarak gösterilmez.
        </Text>
      </Container>
    </div>
  )
}


export default PopitryControlCenterPage
