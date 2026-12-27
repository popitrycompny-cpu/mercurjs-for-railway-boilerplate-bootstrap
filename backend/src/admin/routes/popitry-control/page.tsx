import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { sdk } from "../../lib/sdk"

type ProviderKey = "iyzico" | "paytr" | "stripe"
type ProviderInfo = {
  provider: ProviderKey
  name: string
  medusaProviderId: string
  enabled: boolean
  mode: "test" | "live"
  baseUrl: string | null
  publicConfig: Record<string, unknown>
  hasSecret: boolean
  lastTestStatus: string
  lastTestMessage: string | null
  lastTestedAt: string | null
  version: number
}
type ProviderResponse = { providers: ProviderInfo[] }
type TestResponse = { status: string; message: string; checkoutUrl?: string | null; callbackUrl?: string | null }
type Overview = {
  products: number
  orders: number
  customers: number
  sellers: number
}
type Health = {
  ok: boolean
  databaseConnected: boolean
  canonicalSupabaseDatabase: boolean
  paymentSettingsMigrationApplied: boolean
  postgresVersion?: string
}

const PROVIDER_FIELDS: Record<ProviderKey, Array<{ key: string; label: string; secret: boolean }>> = {
  iyzico: [
    { key: "apiKey", label: "API anahtarı", secret: true },
    { key: "secretKey", label: "Gizli anahtar", secret: true },
  ],
  paytr: [
    { key: "merchantId", label: "Mağaza numarası (merchant_id)", secret: false },
    { key: "merchantKey", label: "Mağaza parolası (merchant_key)", secret: true },
    { key: "merchantSalt", label: "Mağaza gizli anahtarı (merchant_salt)", secret: true },
  ],
  "stripe": [
    { key: "secretKey", label: "Stripe Secret Key", secret: true },
    { key: "publishableKey", label: "Stripe Publishable Key", secret: false },
    { key: "webhookSecret", label: "Webhook Signing Secret", secret: true },
  ],
}

const PROVIDER_ORDER: ProviderKey[] = ["iyzico", "paytr", "stripe"]

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "İşlem tamamlanamadı."

const formatDate = (value: string | null) => {
  if (!value) return "Henüz test edilmedi"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? "Henüz test edilmedi"
    : new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" }).format(date)
}

const PopitryControlCenterPage = () => {
  const queryClient = useQueryClient()
  const [selectedProvider, setSelectedProvider] = useState<ProviderKey>("iyzico")
  const [credentials, setCredentials] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<"test" | "live">("test")
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState("")
  const [message, setMessage] = useState("")
  const [testCheckoutUrl, setTestCheckoutUrl] = useState("")
  const [testCallbackUrl, setTestCallbackUrl] = useState("")

  const providersQuery = useQuery({
    queryKey: ["popitry-mercury-payment-providers"],
    queryFn: () => sdk.client.fetch<ProviderResponse>("/admin/popitry/payment-providers"),
    staleTime: 15_000,
    refetchInterval: 10_000,
    retry: 1,
  })

  const overviewQuery = useQuery({
    queryKey: ["popitry-mercury-overview"],
    queryFn: () => sdk.client.fetch<{ data: Overview }>("/admin/popitry/overview"),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const healthQuery = useQuery({
    queryKey: ["popitry-mercury-health"],
    queryFn: () => sdk.client.fetch<Health>("/admin/popitry/health"),
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const providers = providersQuery.data?.providers || []
  const selected = providers.find((item) => item.provider === selectedProvider && item.mode === mode)
  const fields = PROVIDER_FIELDS[selectedProvider]
  const allCredentialsPresent = fields.every((field) => Boolean(credentials[field.key]?.trim()))
  const anyCredentialsPresent = fields.some((field) => Boolean(credentials[field.key]?.trim()))
  const requiresNewCredentials = Boolean(!selected?.hasSecret && !allCredentialsPresent)

  useEffect(() => {
    if (selected) {
      setMode(selected.mode)
      setEnabled(selected.enabled)
    }
  }, [selected?.provider, selected?.mode, selected?.enabled])

  const statusLabel = (status: string) => {
    if (status === "connection_verified") return "Bağlantı doğrulandı"
    if (status === "test_payment_verified") return "Test ödemesi doğrulandı"
    if (status === "webhook_verified") return "Webhook doğrulandı"
    if (status === "failed") return "Test başarısız"
    return "Test edilmedi"
  }

  const saveProvider = async () => {
    if (anyCredentialsPresent && !allCredentialsPresent) {
      setMessage("Güvenlik için sağlayıcının tüm kimlik bilgilerini birlikte gir.")
      return
    }
    if ((!selected?.hasSecret || requiresNewCredentials) && !allCredentialsPresent) {
      setMessage("İlk kayıt veya mod değişikliği için tüm zorunlu API bilgilerini gir.")
      return
    }
    setBusy("save")
    setMessage("")
    setTestCheckoutUrl("")
    setTestCallbackUrl("")
    try {
      await sdk.client.fetch("/admin/popitry/payment-providers", {
        method: "POST",
        body: {
          provider: selectedProvider,
          mode,
          enabled,
          ...(anyCredentialsPresent ? { credentials } : {}),
        },
      })
      setCredentials({})
      setMessage("Ayarlar Mercury Admin üzerinden güvenli biçimde kaydedildi. Kimlik bilgileri tekrar gösterilmez.")
      await queryClient.invalidateQueries({ queryKey: ["popitry-mercury-payment-providers"] })
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy("")
    }
  }

  const testProvider = async () => {
    setBusy("test")
    setMessage("")
    setTestCheckoutUrl("")
    setTestCallbackUrl("")
    try {
      const result = await sdk.client.fetch<TestResponse>("/admin/popitry/payment-providers/test", {
        method: "POST",
        body: { provider: selectedProvider, mode },
      })
      setMessage(result.message)
      setTestCheckoutUrl(result.checkoutUrl || "")
      setTestCallbackUrl(result.callbackUrl || "")
      await queryClient.invalidateQueries({ queryKey: ["popitry-mercury-payment-providers"] })
    } catch (error) {
      setMessage(errorMessage(error))
      await queryClient.invalidateQueries({ queryKey: ["popitry-mercury-payment-providers"] })
    } finally {
      setBusy("")
    }
  }

  const selectProvider = (provider: ProviderKey) => {
    setSelectedProvider(provider)
    setCredentials({})
    setTestCheckoutUrl("")
    setTestCallbackUrl("")
    setMessage("")
    const config = providers.find((item) => item.provider === provider && item.mode === mode) || providers.find((item) => item.provider === provider && item.mode === "test")
    setMode(config?.mode || "test")
    setEnabled(config?.enabled || false)
  }

  const counts = overviewQuery.data?.data
  const selectedTitle = useMemo(
    () => PROVIDER_ORDER.find((provider) => provider === selectedProvider) || "iyzico",
    [selectedProvider],
  )

  return (
    <div className="flex flex-col gap-y-6 pb-10">
      <div className="flex flex-col gap-y-2">
        <Heading level="h1">Popitry Kontrol Merkezi</Heading>
        <Text className="text-ui-fg-subtle">
          Tek Mercury Admin panelinden Popitry ticaret altyapısını ve ödeme sağlayıcılarını yönet.
        </Text>
      </div>

      <Container className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h3">Ana veritabanı</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {healthQuery.isPending ? "Bağlantı kontrol ediliyor..." : healthQuery.isError ? "Sağlık kontrolü başarısız." : healthQuery.data?.canonicalSupabaseDatabase ? "Mercury API Supabase PostgreSQL'e bağlı." : "Mercury API veritabanı Supabase olarak doğrulanamadı."}
          </Text>
          {healthQuery.data?.postgresVersion ? <Text size="xsmall" className="text-ui-fg-muted">PostgreSQL {healthQuery.data.postgresVersion}</Text> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge color={healthQuery.data?.canonicalSupabaseDatabase ? "green" : "red"}>{healthQuery.data?.canonicalSupabaseDatabase ? "Supabase bağlı" : "Supabase doğrulanmadı"}</Badge>
          <Badge color={healthQuery.data?.paymentSettingsMigrationApplied ? "green" : "orange"}>{healthQuery.data?.paymentSettingsMigrationApplied ? "Ödeme şeması hazır" : "Ödeme migration bekliyor"}</Badge>
        </div>
      </Container>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {[
          ["Ürünler", counts?.products],
          ["Siparişler", counts?.orders],
          ["Müşteriler", counts?.customers],
          ["Satıcılar", counts?.sellers],
        ].map(([label, value]) => (
          <Container key={String(label)} className="flex flex-col gap-y-2">
            <Text size="small" className="text-ui-fg-subtle">{label}</Text>
            {overviewQuery.isPending ? <Skeleton className="h-7 w-16" /> : (
              <Heading level="h2">{overviewQuery.isError ? "—" : Number(value || 0).toLocaleString("tr-TR")}</Heading>
            )}
          </Container>
        ))}
      </div>

      <Container className="flex flex-col gap-y-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">Ödeme sağlayıcıları</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            API bilgilerini burada kaydet. Gizli anahtarlar sunucuda AES-256-GCM ile şifrelenir; tarayıcıya geri gönderilmez.
          </Text>
        </div>

        {providersQuery.isPending ? <Skeleton className="h-24 w-full" /> : null}
        {providersQuery.isError ? (
          <Text className="text-ui-fg-error">Ödeme ayarları yüklenemedi: {errorMessage(providersQuery.error)}</Text>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {PROVIDER_ORDER.map((provider) => {
            const item = providers.find((entry) => entry.provider === provider)
            const active = selectedProvider === provider
            const title = provider === "iyzico" ? "iyzico" : provider === "paytr" ? "PayTR" : "Stripe"
            return (
              <Button
                key={provider}
                size="small"
                variant={active ? "primary" : "secondary"}
                onClick={() => selectProvider(provider)}
              >
                {title} {item?.enabled ? "· Etkin" : ""}
              </Button>
            )
          })}
        </div>

        <div className="rounded-lg border border-ui-border-base p-4 flex flex-col gap-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Heading level="h3">{selectedProvider === "stripe" ? "Stripe" : selectedProvider === "paytr" ? "PayTR" : "iyzico"}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                {selected?.hasSecret ? "Kayıtlı kimlik bilgileri var. Güvenlik nedeniyle tekrar gösterilmez." : "Henüz API bilgisi kaydedilmedi."}
              </Text>
            </div>
            <Badge color={selected?.enabled ? "green" : "grey"}>{selected?.enabled ? "Etkin" : "Devre dışı"}</Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1">
              <Text size="small" weight="plus">Çalışma modu</Text>
              <select
                className="h-9 rounded-md border border-ui-border-base bg-ui-bg-field px-2"
                value={mode}
                onChange={(event) => { setMode(event.target.value as "test" | "live"); setEnabled(false); setCredentials({}); setMessage("Seçilen modun ayrı API bilgileri ve test sonucu kullanılır.") }}
              >
                <option value="test">Test / Sandbox</option>
                <option value="live">Canlı</option>
              </select>
            </label>
            <label className="flex flex-row items-center gap-2 pt-6">
              <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
              <Text size="small" weight="plus">Ödeme yöntemini etkinleştir</Text>
            </label>
          </div>

          {requiresNewCredentials ? (
            <Text size="small" className="text-ui-fg-warning">
              Mod değişti. Bu modun API bilgilerini yeniden girip bağlantı testini tamamlamalısın.
            </Text>
          ) : null}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {fields.map((field) => (
              <label key={field.key} className="flex flex-col gap-1">
                <Text size="small" weight="plus">{field.label}</Text>
                <input
                  className="h-9 rounded-md border border-ui-border-base bg-ui-bg-field px-3"
                  type={field.secret ? "password" : "text"}
                  autoComplete="new-password"
                  value={credentials[field.key] || ""}
                  onChange={(event) => { setCredentials((current) => ({ ...current, [field.key]: event.target.value })); setEnabled(false) }}
                  placeholder={selected?.hasSecret ? "Kayıtlı değeri değiştirmek için yeni değer gir" : "API bilgisi"}
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="small" onClick={saveProvider} isLoading={busy === "save"} disabled={busy !== ""}>
              Ayarları kaydet
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={testProvider}
              isLoading={busy === "test"}
              disabled={busy !== "" || !selected?.hasSecret || requiresNewCredentials || anyCredentialsPresent}
            >
              Bağlantıyı test et
            </Button>
            <Badge color={selected?.lastTestStatus === "connection_verified" ? "green" : selected?.lastTestStatus === "failed" ? "red" : "grey"}>
              {statusLabel(selected?.lastTestStatus || "not_tested")}
            </Badge>
          </div>

          {selected?.lastTestMessage ? (
            <Text size="small" className="text-ui-fg-subtle">{selected.lastTestMessage}</Text>
          ) : null}
          {selected?.lastTestedAt ? (
            <Text size="xsmall" className="text-ui-fg-muted">Son test: {formatDate(selected.lastTestedAt)}</Text>
            <Text size="xsmall" className="text-ui-fg-muted">Storefront provider ID: {selected.medusaProviderId}</Text>
          ) : null}
          {message ? <Text size="small" className="text-ui-fg-subtle">{message}</Text> : null}
          {testCheckoutUrl ? (
            <div className="flex flex-col gap-y-2 rounded-md bg-ui-bg-subtle p-3">
              <Text size="small" weight="plus">Test ödeme formu hazır</Text>
              <Text size="small" className="text-ui-fg-subtle">Bu bağlantı 1,00 TL test oturumu açar. Canlı modda gerçek tahsilat oluşabilir; test modunu kullanmanı öneririm.</Text>
              <a className="text-ui-fg-interactive underline" href={testCheckoutUrl} target="_blank" rel="noopener noreferrer">Test ödeme formunu aç</a>
              {selectedProvider === "paytr" && testCallbackUrl ? <Text size="small" className="text-ui-fg-subtle">PayTR Bildirim URL: {testCallbackUrl} — bu adresi PayTR Mağaza Paneli bildirim ayarına kaydet.</Text> : null}
            </div>
          ) : null}
          {selectedProvider === "stripe" && testCallbackUrl ? (
            <div className="flex flex-col gap-y-2 rounded-md bg-ui-bg-subtle p-3">
              <Text size="small" weight="plus">Stripe webhook doğrulaması</Text>
              <Text size="small" className="text-ui-fg-subtle">Bu URL'yi Stripe Dashboard'da webhook endpoint olarak ekle. Test modunda bir test event'i gönder; canlı modda canlı hesap üzerinden imzalı bir event gönder.</Text>
              <Text size="small" className="font-mono break-all">{testCallbackUrl}</Text>
            </div>
          ) : null}
        </div>
      </Container>

      <Container className="flex flex-col gap-y-3">
        <Heading level="h2">Mercury ticaret modülleri</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Ürün, sipariş, müşteri, satıcı, stok, kampanya ve mağaza yönetimi aynı Mercury Admin oturumunda kalır.
        </Text>
        <div className="flex flex-wrap gap-2">
          <Button size="small" variant="secondary" asChild><a href="/products">Ürünler</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/orders">Siparişler</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/sellers">Satıcılar</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/customers">Müşteriler</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/promotions">Kampanyalar</a></Button>
          <Button size="small" variant="secondary" asChild><a href="/settings/store">Mağaza ayarları</a></Button>
        </div>
      </Container>
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Popitry Merkezi",
})

export default PopitryControlCenterPage
