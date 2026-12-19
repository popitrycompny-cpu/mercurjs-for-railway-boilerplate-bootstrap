import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { sdk } from "../../lib/sdk"

const ADMINIUM_FUNCTION_URL =
  "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api"
const ADMINIUM_PUBLISHABLE_KEY =
  "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"
const COMMERCE_API_URL =
  "https://popitry-api-edge.popitrycompny.workers.dev"
const CUSTOMER_STORE_URL = "https://popitry-customer-web.pages.dev"
const SELLER_PORTAL_URL = "https://popitry-seller-web.pages.dev"
const CANVAS_URL = "https://fluttercanvas-studio.pages.dev"
const SSO_STORAGE_KEY = "popitry_adminium_sso_token"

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

type CommerceHealth = {
  ok?: boolean
  service?: string
  databaseConnected?: boolean
}

type SiteSettings = {
  siteName?: string
  siteDescription?: string
  announcementText?: string
  maintenanceMode?: boolean
  maintenanceTitle?: string
  maintenanceMessage?: string
  appKillSwitch?: boolean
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

type MercuryHealth = {
  status: string
  service: string
  timestamp: string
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

const PopitryControlCenterPage = () => {
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    try { return window.sessionStorage.getItem(SSO_STORAGE_KEY) } catch { return null }
  })
  const [ssoBusy, setSsoBusy] = useState(false)
  const [ssoError, setSsoError] = useState("")
  const [twoFactorToken, setTwoFactorToken] = useState("")
  const [twoFactorCode, setTwoFactorCode] = useState("")
  const [canvasOpen, setCanvasOpen] = useState(false)
  const [revokeBusy, setRevokeBusy] = useState(false)
  const [maintenanceMode, setMaintenanceMode] = useState(false)
  const [maintenanceTitle, setMaintenanceTitle] = useState("Sistem Bakımda")
  const [maintenanceMessage, setMaintenanceMessage] = useState("Daha iyi bir alışveriş deneyimi sunabilmek için kısa süreli bakım yapıyoruz.")
  const [appKillSwitch, setAppKillSwitch] = useState(false)
  const [siteName, setSiteName] = useState("Popitry")
  const [siteDescription, setSiteDescription] = useState("")
  const [announcementText, setAnnouncementText] = useState("")
  const [splashEnabled, setSplashEnabled] = useState(false)
  const [splashTitle, setSplashTitle] = useState("")
  const [splashBadge, setSplashBadge] = useState("")
  const [splashSubtitle, setSplashSubtitle] = useState("")
  const [splashImage, setSplashImage] = useState("")
  const [splashBackgroundColor, setSplashBackgroundColor] = useState("#0A0A14")
  const [splashGradientColor, setSplashGradientColor] = useState("#1E1B4B")
  const [splashAccentColor, setSplashAccentColor] = useState("#A855F7")
  const [splashDurationSeconds, setSplashDurationSeconds] = useState(3)
  const [siteSaveBusy, setSiteSaveBusy] = useState(false)
  const [siteSaveMessage, setSiteSaveMessage] = useState("")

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
        try { window.sessionStorage.removeItem(SSO_STORAGE_KEY) } catch {}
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
    queryFn: async () => {
      const response = await fetch("https://popitry-mercur-api.onrender.com/health", {
        method: "GET",
        headers: { accept: "application/json" },
        cache: "no-store",
      })
      if (!response.ok) throw new Error("Mercury API sağlık kontrolü başarısız.")
      return (await response.json()) as MercuryHealth
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const {
    data: commerceHealth,
    isPending: commerceHealthLoading,
    isError: commerceHealthError,
    refetch: refetchCommerceHealth,
    isFetching: commerceHealthFetching,
  } = useQuery({
    queryKey: ["popitry-control-center", "commerce-health"],
    queryFn: async () => {
      const response = await fetch(COMMERCE_API_URL + "/api/dashboard/health", {
        method: "GET",
        headers: { accept: "application/json", "cache-control": "no-cache" },
        cache: "no-store",
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload?.message || "Commerce API sağlık kontrolü başarısız.")
      return payload as CommerceHealth
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const connectPopitry = async () => {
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
      window.sessionStorage.setItem(SSO_STORAGE_KEY, result.token)
      setAdminToken(result.token)
      setTwoFactorToken("")
    } catch (error) {
      setSsoError(error instanceof Error ? error.message : "Popitry bağlantısı kurulamadı.")
    } finally {
      setSsoBusy(false)
    }
  }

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
      window.sessionStorage.setItem(SSO_STORAGE_KEY, result.token)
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
    try { window.sessionStorage.removeItem(SSO_STORAGE_KEY) } catch {}
    setAdminToken(null)
    setCanvasOpen(false)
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
        try { window.sessionStorage.removeItem(SSO_STORAGE_KEY) } catch {}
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
        try { window.sessionStorage.removeItem(SSO_STORAGE_KEY) } catch {}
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

  useEffect(() => {
    const settings = siteSettings?.settings
    if (!settings) return
    setSiteName(settings.siteName || "Popitry")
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
  }, [siteSettings])

  const saveSiteControls = async () => {
    if (!adminToken) return
    if ((maintenanceMode || appKillSwitch) && !window.confirm(
      appKillSwitch
        ? "ACİL DURDURMA: Müşteri uygulamasını bakım ekranına alacaksın. Devam etmek istiyor musun?"
        : "Bakım modunu açıp müşteri uygulamasını geçici olarak kapatmak istiyor musun?"
    )) return

    setSiteSaveBusy(true)
    setSiteSaveMessage("")
    try {
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/settings", {
        method: "PUT",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          authorization: "Bearer " + adminToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          siteName,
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
        }),
      })
      const payload = await response.json()
      if (response.status === 401) {
        try { window.sessionStorage.removeItem(SSO_STORAGE_KEY) } catch {}
        setAdminToken(null)
        throw new Error("Yönetici oturumu sona erdi. Tekrar bağlan.")
      }
      if (!response.ok || payload?.success !== true) {
        throw new Error(payload?.message || "Site ayarları kaydedilemedi.")
      }
      setSiteSaveMessage("Site ayarları üretim veritabanına kaydedildi.")
      await refetchSiteSettings()
    } catch (error) {
      setSiteSaveMessage(error instanceof Error ? error.message : "Site ayarları kaydedilemedi.")
    } finally {
      setSiteSaveBusy(false)
    }
  }

  const refreshAll = async () => {
    await Promise.all([
      refetchDashboard(),
      refetchCommerceHealth(),
      refetchMercuryHealth(),
      refetchSiteSettings(),
      refetchSalesAnalytics(),
    ])
  }

  const stats = dashboard?.stats

  return (
    <div className="flex flex-col gap-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">Popitry Yönetim Merkezi</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Canlı mağaza verileri, müşteri ve satıcı siteleri, görsel düzenleyici ve Mercury bağlantısı.
          </Text>
        </div>
        <Button size="small" variant="secondary" onClick={refreshAll} isLoading={dashboardFetching || commerceHealthFetching}>
          Verileri yenile
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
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
        <Container className="flex flex-col gap-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-y-1">
              <Heading level="h2">Popitry Commerce API</Heading>
              <Text size="small" className="text-ui-fg-subtle">Cloudflare Worker → Supabase üretim veritabanı</Text>
            </div>
            {commerceHealthLoading ? <Badge color="grey">Kontrol ediliyor</Badge>
              : commerceHealthError || !commerceHealth?.databaseConnected ? <Badge color="red">Bağlantı sorunu</Badge>
              : <Badge color="green">Veritabanı bağlı</Badge>}
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {commerceHealthLoading ? "Üretim API kontrol ediliyor…"
              : commerceHealthError ? "Canlı Commerce API sağlık kontrolü başarısız."
              : `${commerceHealth?.service || "Popitry Commerce API"} · Supabase veritabanı: ${commerceHealth?.databaseConnected ? "bağlı" : "bağlı değil"}`}
          </Text>
          <div><Button size="small" variant="secondary" onClick={() => refetchCommerceHealth()} isLoading={commerceHealthFetching}>Tekrar kontrol et</Button></div>
        </Container>
      </div>

      <div className="flex flex-col gap-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-y-1">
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
              <StatCard label="Ürün" value={formatNumber(stats?.totalProducts)} loading={dashboardLoading} />
              <StatCard label="Sipariş" value={formatNumber(stats?.totalOrders)} loading={dashboardLoading} />
              <StatCard label="Müşteri" value={formatNumber(stats?.totalCustomers)} loading={dashboardLoading} />
              <StatCard label="Satıcı mağazası" value={formatNumber(stats?.totalStores)} loading={dashboardLoading} />
              <StatCard label="Ödenmiş satış cirosu" value={formatMoney(stats?.totalRevenue)} loading={dashboardLoading} hint="TRY" />
              <StatCard label="Bekleyen sipariş" value={formatNumber(stats?.pendingOrders)} loading={dashboardLoading} />
              <StatCard label="Düşük stoklu ürün" value={formatNumber(stats?.lowStockProducts)} loading={dashboardLoading} />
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
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">Site ve uygulama kontrolü</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Bu ayarlar doğrudan popitry-production veritabanına kaydedilir ve müşteri uygulamasının herkese açık ayar API'sinden okunur.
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
            <Text size="small" weight="plus">Site adı</Text>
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
              <span className="text-xs text-ui-fg-subtle">Müşteri uygulamasını bakım ekranına alır. Sunucuyu kapatmaz.</span>
            </span>
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={appKillSwitch} onChange={(event) => setAppKillSwitch(event.target.checked)} className="mt-1" />
            <span className="flex flex-col gap-y-1">
              <span className="text-sm font-medium">Acil uygulama durdurma</span>
              <span className="text-xs text-ui-fg-subtle">Uygulama başlangıcında bakım ekranını zorlar. Bu bir sunucu kapatma komutu değildir.</span>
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
            <Heading level="h3">Açılış ekranı</Heading>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={splashEnabled} onChange={(event) => setSplashEnabled(event.target.checked)} />
              Açılış ekranını etkinleştir
            </label>
          </div>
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
                placeholder="https://..."
                className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-9 rounded-md border px-3 outline-none" />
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
        <div className="flex flex-wrap items-center gap-3">
          <Button size="small" onClick={saveSiteControls} isLoading={siteSaveBusy} disabled={siteSettingsLoading || !adminToken}>
            Site ayarlarını kaydet
          </Button>
          <Button size="small" variant="secondary" onClick={() => refetchSiteSettings()}>
            Kayıtlı ayarları yeniden yükle
          </Button>
          {siteSaveMessage ? <Text size="small" className="text-ui-fg-subtle">{siteSaveMessage}</Text> : null}
        </div>
      </Container>

      <div className="flex flex-col gap-y-2">
        <Heading level="h2">Canlı Popitry uygulamaları</Heading>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <LinkCard
            title="Müşteri mağazası"
            description="Gerçek müşteri sitesi: ürün keşfi, sepet, ödeme ve sipariş deneyimi."
            href={CUSTOMER_STORE_URL}
            action="Müşteri sitesini aç"
          />
          <LinkCard
            title="Satıcı paneli"
            description="Satıcıların mağaza, ürün, stok ve sipariş yönetimi."
            href={SELLER_PORTAL_URL}
            action="Satıcı panelini aç"
          />
        </div>
      </div>

      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Gerçek ekran düzenleyici</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              FlutterCanvas gerçek Popitry ekran taslaklarını ve yayınlanmış düzenleri düzenler. Tek oturum Mercury üzerinden güvenli SSO ile açılır.
            </Text>
          </div>
          {adminToken ? (
            <Button size="small" onClick={() => setCanvasOpen((open) => !open)}>
              {canvasOpen ? "Düzenleyiciyi gizle" : "Düzenleyiciyi aç"}
            </Button>
          ) : (
            <Button size="small" variant="secondary" onClick={connectPopitry} isLoading={ssoBusy}>
              Önce güvenli bağlantı kur
            </Button>
          )}
        </div>
        {canvasOpen && adminToken ? (
          <div className="overflow-hidden rounded-lg border">
            <iframe
              title="Popitry FlutterCanvas gerçek ekran düzenleyici"
              src={CANVAS_URL + "/#token=" + encodeURIComponent(adminToken)}
              className="h-[900px] w-full bg-white"
              allow="clipboard-read; clipboard-write"
              referrerPolicy="strict-origin"
            />
          </div>
        ) : (
          <Text size="xsmall" className="text-ui-fg-muted">
            Düzenleyici açıldığında masaüstü, tablet ve telefon önizlemeleri; blok ekleme, silme, sıralama, taslak kaydetme ve yayınlama araçları görüntülenir.
          </Text>
        )}
      </Container>

      <Container className="flex flex-col gap-y-2">
        <Heading level="h2">Mercury yönetim modülleri</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Standart ticaret işlemleri tek Mercury panelinde kalır; ürün, sipariş, stok, müşteri, satıcı, kampanya ve mağaza ayarları bu ekranlardan yönetilir.
        </Text>
        <div className="flex flex-wrap gap-2">
          <Button size="small" variant="secondary" asChild><a href="/app/products">Ürünler</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/app/orders">Siparişler</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/app/sellers">Satıcılar</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/app/customers">Müşteriler</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/app/promotions">Kampanyalar</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/app/settings/store">Mağaza ayarları</a></Button>
        </div>
      </Container>
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Popitry Merkezi",
})

export default PopitryControlCenterPage
