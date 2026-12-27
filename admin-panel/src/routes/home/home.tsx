import {
  ArrowUpRightMini,
  BuildingStorefront,
  CurrencyDollar,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Users,
} from "@medusajs/icons"
import { Badge, Button, Container, Heading, Skeleton, Table, Text } from "@medusajs/ui"
import type { HttpTypes } from "@medusajs/types"
import {
  useCustomers,
  useOrders,
  useProducts,
  useStore,
} from "@hooks/api"
import { useSellers } from "@hooks/api/sellers"
import type { ComponentType } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"

const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "long",
  year: "numeric",
})

const formatMoney = (value?: number | null, currency = "try") => {
  if (value === undefined || value === null || Number.isNaN(Number(value))) {
    return "-"
  }

  try {
    return new Intl.NumberFormat("tr-TR", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 2,
    }).format(Number(value))
  } catch {
    return `${Number(value).toFixed(2)} ${currency.toUpperCase()}`
  }
}

const statusColor: Record<
  string,
  "green" | "red" | "blue" | "orange" | "grey" | "purple"
> = {
  pending: "orange",
  completed: "green",
  draft: "grey",
  archived: "grey",
  canceled: "red",
  requires_action: "purple",
}

const shortcuts = [
  {
    title: "Ürünler",
    description: "Katalog, varyant ve stok yönetimi",
    to: "/products",
    icon: ShoppingBag,
  },
  {
    title: "Siparişler",
    description: "Sipariş, teslimat ve iade takibi",
    to: "/orders",
    icon: ShoppingCart,
  },
  {
    title: "Müşteriler",
    description: "Müşteri kayıtları ve hesapları",
    to: "/customers",
    icon: Users,
  },
  {
    title: "Satıcılar",
    description: "Mağaza başvuruları ve satıcılar",
    to: "/sellers",
    icon: BuildingStorefront
  },
  {
    title: "Kampanyalar",
    description: "Promosyon ve indirim kuralları",
    to: "/promotions",
    icon: Tag,
  },
  {
    title: "Komisyon",
    description: "Komisyon kuralları ve oranları",
    to: "/commission",
    icon: CurrencyDollar,
  },
]

const customerStoreUrl = "https://popitry-plus.popitrycompny.workers.dev/"
const sellerPortalUrl =
  import.meta.env.VITE_MEDUSA_VENDOR_URL?.trim() ||
  "https://popitry-seller-web.pages.dev"

const StatCard = ({
  label,
  value,
  to,
  icon: Icon,
  loading,
}: {
  label: string
  value?: number
  to: string
  icon: ComponentType<{ className?: string }>
  loading: boolean
}) => (
  <Link
    to={to}
    className="border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-subtle group flex flex-col gap-y-3 rounded-lg border p-4 transition-colors"
  >
    <div className="flex items-center justify-between">
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {label}
      </Text>
      <Icon className="text-ui-fg-muted h-4 w-4" />
    </div>
    {loading ? (
      <Skeleton className="h-8 w-16" />
    ) : (
      <Text size="xlarge" leading="compact" weight="plus">
        {value === undefined ? "-" : new Intl.NumberFormat("tr-TR").format(value)}
      </Text>
    )}
    <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
      Tümünü görüntüle
    </Text>
  </Link>
)

export const Home = () => <Navigate to="/popitry" replace />

// Retained for reference; the active home is the Supabase-backed Popitry center.
export const LegacyMedusaHome = () => {
  const navigate = useNavigate()

  const {
    orders,
    count: orderCount,
    isLoading: ordersLoading,
    isError: ordersError,
    refetch: refetchOrders,
  } = useOrders({ limit: 5, order: "-created_at" })
  const { count: productCount, isLoading: productsLoading } = useProducts({
    limit: 1,
  })
  const { count: customerCount, isLoading: customersLoading } = useCustomers({
    limit: 1,
  })
  const { count: sellerCount, isLoading: sellersLoading } = useSellers({
    limit: 1,
  })
  const { store } = useStore()

  const recentOrders = (orders ?? []) as unknown as HttpTypes.AdminOrder[]

  return (
    <div className="flex flex-col gap-y-6">
      <Container className="p-0">
        <div className="flex flex-col gap-y-4 p-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-y-1">
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              POPITRY YÖNETİM PANELİ
            </Text>
            <Heading level="h1">
              {store?.name ? `${store.name} mağaza özeti` : "Mağaza özeti"}
            </Heading>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {dateFormatter.format(new Date())} · Pazar yeri operasyonlarını tek
              ekrandan yönet.
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
            <Button size="small" variant="secondary" asChild>
              <Link to="/popitry">Popitry Kontrol Merkezi</Link>
            </Button>
            <Button size="small" variant="secondary" asChild>
              <Link to="/products/create">Ürün ekle</Link>
            </Button>
            <Button size="small" asChild>
              <Link to="/orders">Siparişleri aç</Link>
            </Button>
          </div>
        </div>
      </Container>

      <Container className="p-0">
        <div className="flex flex-col gap-y-3 p-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Popitry bağlantıları</Heading>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              Canlı müşteri mağazasını ve satıcı çalışma alanını ayrı sekmede aç.
            </Text>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="small" variant="secondary" asChild>
              <a href={customerStoreUrl} target="_blank" rel="noopener noreferrer">
                Müşteri sitesini aç
                <ArrowUpRightMini className="ml-1 h-4 w-4" />
              </a>
            </Button>
            <Button size="small" variant="secondary" asChild>
              <a href={sellerPortalUrl} target="_blank" rel="noopener noreferrer">
                Satıcı panelini aç
                <ArrowUpRightMini className="ml-1 h-4 w-4" />
              </a>
            </Button>
          </div>
        </div>
      </Container>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Siparişler"
          value={orderCount}
          to="/orders"
          icon={ShoppingCart}
          loading={ordersLoading}
        />
        <StatCard
          label="Ürünler"
          value={productCount}
          to="/products"
          icon={ShoppingBag}
          loading={productsLoading}
        />
        <StatCard
          label="Müşteriler"
          value={customerCount}
          to="/customers"
          icon={Users}
          loading={customersLoading}
        />
        <StatCard
          label="Satıcılar"
          value={sellerCount}
          to="/sellers"
          icon={BuildingStorefront}
          loading={sellersLoading}
        />
      </div>

      <Container className="p-0">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Son siparişler</Heading>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              En yeni beş sipariş.
            </Text>
          </div>
          <Button size="small" variant="transparent" asChild>
            <Link to="/orders">Tümünü gör</Link>
          </Button>
        </div>
        <div className="border-ui-border-base border-t">
          {ordersLoading ? (
            <div className="flex flex-col gap-y-3 p-6">
              {[0, 1, 2, 3, 4].map((key) => (
                <Skeleton key={key} className="h-10 w-full" />
              ))}
            </div>
          ) : ordersError ? (
            <div className="flex flex-col items-start gap-y-2 p-6">
              <Text size="small" weight="plus">
                Siparişler yüklenemedi.
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                Yönetim API bağlantısını kontrol et.
              </Text>
              <Button size="small" variant="secondary" onClick={() => refetchOrders()}>
                Tekrar dene
              </Button>
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="flex flex-col items-start gap-y-1 p-6">
              <Text size="small" weight="plus">
                Henüz sipariş yok.
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                İlk sipariş geldiğinde burada görünür.
              </Text>
            </div>
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Sipariş</Table.HeaderCell>
                  <Table.HeaderCell>Müşteri</Table.HeaderCell>
                  <Table.HeaderCell>Durum</Table.HeaderCell>
                  <Table.HeaderCell>Tarih</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">Tutar</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {recentOrders.map((order) => (
                  <Table.Row
                    key={order.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/orders/${order.id}`)}
                  >
                    <Table.Cell>
                      <Text size="small" weight="plus" leading="compact">
                        #{order.display_id ?? order.id.slice(-6)}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Text size="small" leading="compact">
                        {order.email ?? "-"}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge
                        size="2xsmall"
                        color={(order.status && statusColor[order.status]) ?? "grey"}
                      >
                        {order.status ?? "-"}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell>
                      <Text size="small" leading="compact">
                        {order.created_at
                          ? dateFormatter.format(new Date(order.created_at))
                          : "-"}
                      </Text>
                    </Table.Cell>
                    <Table.Cell className="text-right">
                      <Text size="small" leading="compact" weight="plus">
                        {formatMoney(order.total, order.currency_code)}
                      </Text>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
        </div>
      </Container>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shortcuts.map(({ title, description, to, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-subtle group flex items-start gap-x-3 rounded-lg border p-4 transition-colors"
          >
            <span className="bg-ui-bg-component text-ui-fg-subtle flex h-9 w-9 shrink-0 items-center justify-center rounded-md">
              <Icon className="h-4 w-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-y-1">
              <Text size="small" weight="plus" leading="compact">
                {title}
              </Text>
              <Text size="small" leading="compact" className="text-ui-fg-subtle">
                {description}
              </Text>
            </span>
            <ArrowUpRightMini className="text-ui-fg-muted mt-0.5 h-4 w-4 shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  )
}
