import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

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
    : new Intl.DateTimeFormat("tr-TR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(date)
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
          "cache-control": "no-cache",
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

  const refreshAll = async () => {
    await Promise.all([refetchDashboard(), refetchCommerceHealth()])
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

      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Canlı Popitry Commerce API</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Cloudflare Worker → Supabase üretim veritabanı sağlık kontrolü.
            </Text>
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
        {commerceHealthError ? (
          <div>
            <Button size="small" variant="secondary" onClick={() => refetchCommerceHealth()} isLoading={commerceHealthFetching}>
              Yeniden kontrol et
            </Button>
          </div>
        ) : null}
      </Container>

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
