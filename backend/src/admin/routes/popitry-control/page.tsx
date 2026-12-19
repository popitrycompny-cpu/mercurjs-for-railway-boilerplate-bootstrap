import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"

import { sdk } from "../../lib/sdk"

type OverviewResponse = {
  data: {
    products: { total: number }
    orders: { total: number }
    customers: { total: number }
  }
  source: string
  generated_at: string
}

type HealthResponse = {
  status: string
  service: string
  timestamp: string
}

const customerStoreUrl =
  import.meta.env.VITE_MEDUSA_STOREFRONT_URL?.trim() ||
  "https://popitry-customer-web.pages.dev"

const sellerPortalUrl =
  import.meta.env.VITE_MEDUSA_VENDOR_URL?.trim() ||
  "https://popitry-seller-web.pages.dev"

const canvasUrl =
  import.meta.env.VITE_POPITRY_CANVAS_URL?.trim() ||
  "https://fluttercanvas-studio.pages.dev"

const backendUrl = (import.meta.env.VITE_MEDUSA_BACKEND_URL || "").replace(/\/+$/, "")

const formatDate = (value?: string) => {
  if (!value) return "Henüz ölçüm alınmadı"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Tarih bilgisi okunamadı"
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date)
}

const StatCard = ({
  label,
  value,
  loading,
}: {
  label: string
  value?: number
  loading: boolean
}) => (
  <Container className="flex flex-col gap-y-2">
    <Text size="small" className="text-ui-fg-subtle">{label}</Text>
    {loading ? (
      <Skeleton className="h-8 w-24" />
    ) : (
      <Heading level="h1">{(value ?? 0).toLocaleString("tr-TR")}</Heading>
    )}
  </Container>
)

const ExternalLinkCard = ({
  title,
  description,
  href,
  action,
  note,
}: {
  title: string
  description: string
  href: string
  action: string
  note?: string
}) => (
  <Container className="flex flex-col gap-y-3">
    <div className="flex flex-col gap-y-1">
      <Heading level="h2">{title}</Heading>
      <Text size="small" className="text-ui-fg-subtle">{description}</Text>
      {note ? <Text size="xsmall" className="text-ui-fg-subtle">{note}</Text> : null}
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
  const {
    data: overview,
    isPending: overviewLoading,
    isError: overviewError,
    error: overviewErrorValue,
    refetch: refetchOverview,
    isFetching: overviewFetching,
  } = useQuery({
    queryKey: ["popitry-control-center", "overview"],
    queryFn: () => sdk.client.fetch<OverviewResponse>("/admin/custom", { method: "GET" }),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })

  const {
    data: health,
    isPending: healthLoading,
    isError: healthError,
    refetch: refetchHealth,
    isFetching: healthFetching,
  } = useQuery({
    queryKey: ["popitry-control-center", "api-health"],
    queryFn: async () => {
      const response = await fetch(`${backendUrl}/health`, {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      })
      if (!response.ok) {
        throw new Error(`API sağlık kontrolü başarısız: HTTP ${response.status}`)
      }
      return (await response.json()) as HealthResponse
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const refreshAll = async () => {
    await Promise.all([refetchOverview(), refetchHealth()])
  }

  return (
    <div className="flex flex-col gap-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">Popitry Yönetim Merkezi</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Tek Mercury oturumundan mağaza bağlantılarını ve gerçek sistem özetini takip et.
          </Text>
        </div>
        <Button size="small" variant="secondary" onClick={refreshAll} isLoading={overviewFetching || healthFetching}>
          Verileri yenile
        </Button>
      </div>

      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Mercury API durumu</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Sağlık kontrolü her 30 saniyede bir yenilenir.
            </Text>
          </div>
          {healthLoading ? (
            <Badge color="grey">Kontrol ediliyor</Badge>
          ) : healthError ? (
            <Badge color="red">Bağlantı hatası</Badge>
          ) : (
            <Badge color="green">Çalışıyor</Badge>
          )}
        </div>
        <Text size="small" className="text-ui-fg-subtle">
          {healthLoading
            ? "Mercury API kontrol ediliyor…"
            : healthError
              ? "Mercury API sağlık endpoint'ine ulaşılamadı. Render servis ve CORS ayarlarını kontrol et."
              : `${health?.service || "Mercury API"} · Son yanıt: ${formatDate(health?.timestamp)}`}
        </Text>
        {healthError ? (
          <div>
            <Button size="small" variant="secondary" onClick={() => refetchHealth()} isLoading={healthFetching}>
              Yeniden kontrol et
            </Button>
          </div>
        ) : null}
      </Container>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <StatCard label="Mercury kataloğundaki ürün" value={overview?.data.products.total} loading={overviewLoading} />
        <StatCard label="Mercury siparişleri" value={overview?.data.orders.total} loading={overviewLoading} />
        <StatCard label="Mercury müşteri kayıtları" value={overview?.data.customers.total} loading={overviewLoading} />
      </div>

      {overviewError ? (
        <Container className="flex flex-col gap-y-2">
          <Heading level="h2">Veri özeti alınamadı</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {overviewErrorValue instanceof Error ? overviewErrorValue.message : "Mercury admin API yanıt vermedi."}
          </Text>
          <div>
            <Button size="small" variant="secondary" onClick={() => refetchOverview()} isLoading={overviewFetching}>
              Tekrar dene
            </Button>
          </div>
        </Container>
      ) : (
        <Text size="xsmall" className="text-ui-fg-muted">
          Kaynak: {overview?.source || "Mercury API"} · Son veri: {formatDate(overview?.generated_at)}
        </Text>
      )}

      <div className="flex flex-col gap-y-2">
        <Heading level="h2">Canlı Popitry uygulamaları</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Bu bağlantılar Cloudflare Pages üzerinde yayınlanan gerçek müşteri ve satıcı uygulamalarına gider.
        </Text>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <ExternalLinkCard
            title="Müşteri mağazası"
            description="Ürün kataloğunu, ana sayfayı ve müşteri alışveriş deneyimini aç."
            href={customerStoreUrl}
            action="Müşteri sitesini aç"
          />
          <ExternalLinkCard
            title="Satıcı paneli"
            description="Satıcıların ürün ve mağaza işlemlerini yaptığı uygulamayı aç."
            href={sellerPortalUrl}
            action="Satıcı panelini aç"
          />
        </div>
      </div>

      <div className="flex flex-col gap-y-2">
        <Heading level="h2">Görsel arayüz düzenleyici</Heading>
        <ExternalLinkCard
          title="FlutterCanvas Studio"
          description="Müşteri uygulamasının gerçek ekranlarını taslak olarak düzenleyen mevcut görsel editör."
          href={canvasUrl}
          action="Görsel düzenleyiciyi aç"
          note="Editörün bu Mercury oturumuyla tek oturum (SSO) bağlantısı henüz kurulmuş değil; mevcut editör kendi oturum doğrulamasını kullanır."
        />
      </div>

      <Container className="flex flex-col gap-y-2">
        <Heading level="h2">Mevcut yönetim modülleri</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Ürün, sipariş, stok, müşteri, satıcı, kampanya ve komisyon işlemleri Mercury'nin mevcut modüllerinden yönetilir.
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
