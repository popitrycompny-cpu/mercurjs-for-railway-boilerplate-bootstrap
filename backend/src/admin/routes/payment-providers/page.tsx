import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { sdk } from "../../lib/sdk"

type CredentialField = {
  key: string
  label: string
  required: boolean
}

type PaymentProvider = {
  provider: string
  name: string
  enabled: boolean
  mode: "test" | "live"
  baseUrl: string | null
  publicConfig: Record<string, unknown>
  hasSecret: boolean
  lastTestStatus: string
  lastTestMessage: string | null
  lastTestedAt: string | null
  version: number
  adapterAvailable: boolean
  liveAvailable: boolean
  liveBlockReason: string | null
  webhookUrl: string | null
  credentialFields: CredentialField[]
}

type ProviderResponse = {
  providers: PaymentProvider[]
  encryptionReady: boolean
}

type SavePayload = {
  provider: string
  mode: "test" | "live"
  enabled: boolean
  credentials?: Record<string, string>
}

const queryKey = ["popitry-payment-provider-settings"]

function statusLabel(status: string) {
  if (status === "connection_verified") return "Bağlantı doğrulandı"
  if (status === "sandbox_ready") return "Test ortamı hazır"
  if (status === "test_payment_verified") return "Test ödemesi doğrulandı"
  if (status === "failed") return "Bağlantı başarısız"
  return "Henüz test edilmedi"
}

function statusColor(status: string): "green" | "red" | "orange" | "grey" {
  if (status === "connection_verified" || status === "sandbox_ready" || status === "test_payment_verified") return "green"
  if (status === "failed") return "red"
  return "grey"
}

function ProviderCard({ provider }: { provider: PaymentProvider }) {
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<"test" | "live">(provider.mode)
  const [enabled, setEnabled] = useState(provider.enabled)
  const [credentials, setCredentials] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState("")

  useEffect(() => {
    setMode(provider.mode)
    setEnabled(provider.enabled)
  }, [provider.version, provider.mode, provider.enabled])

  const saveMutation = useMutation({
    mutationFn: async (payload: SavePayload) => sdk.client.fetch("/admin/popitry/payment-providers", {
      method: "POST",
      body: payload,
    }),
    onSuccess: async () => {
      setCredentials({})
      setNotice("Ayarlar güvenli biçimde kaydedildi. Değişen anahtar veya mod için yeniden bağlantı testi yap.")
      await queryClient.invalidateQueries({ queryKey })
    },
    onError: (error: unknown) => setNotice(error instanceof Error ? error.message : "Ayarlar kaydedilemedi."),
  })

  const testMutation = useMutation({
    mutationFn: async () => sdk.client.fetch("/admin/popitry/payment-providers/test", {
      method: "POST",
      body: { provider: provider.provider },
    }),
    onSuccess: async (result: any) => {
      setNotice(result?.message || "Bağlantı testi tamamlandı.")
      await queryClient.invalidateQueries({ queryKey })
    },
    onError: (error: unknown) => setNotice(error instanceof Error ? error.message : "Bağlantı testi başarısız."),
  })

  const credentialsChanged = Object.values(credentials).some((value) => value.trim().length > 0)
  const save = () => {
    const supplied = Object.fromEntries(
      Object.entries(credentials).filter(([, value]) => value.trim().length > 0),
    )
    if (Object.keys(supplied).length > 0 || !provider.hasSecret) {
      const missing = provider.credentialFields
        .filter((field) => field.required && !supplied[field.key])
        .map((field) => field.label)
      if (missing.length > 0) {
        setNotice("İlk kayıt veya anahtar yenilemede tüm zorunlu alanlar doldurulmalı: " + missing.join(", "))
        return
      }
    }
    saveMutation.mutate({
      provider: provider.provider,
      mode,
      enabled,
      ...(Object.keys(supplied).length ? { credentials: supplied } : {}),
    })
  }

  return (
    <Container className="flex flex-col gap-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">{provider.name}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {provider.provider === "iyzico"
              ? "iyzico Checkout Form ile kart ve taksitli ödeme."
              : provider.provider === "paytr"
                ? "PayTR iFrame API ile kart ödemesi."
                : "Satıcı ödemeleri ve Stripe Connect hesapları."}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Badge color={statusColor(provider.lastTestStatus)}>{statusLabel(provider.lastTestStatus)}</Badge>
          <Badge color={provider.enabled ? "green" : "grey"}>{provider.enabled ? "Etkin" : "Kapalı"}</Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1">
          <Text size="small" weight="plus">Çalışma modu</Text>
          <select
            className="h-9 rounded-md border border-ui-border-base bg-ui-bg-field px-3 text-sm"
            value={mode}
            onChange={(event) => {
              setMode(event.target.value as "test" | "live")
              setEnabled(false)
              setNotice("Mod değişti. Kaydet ve yeni modda tekrar bağlantı testi yap.")
            }}
          >
            <option value="test">Test / Sandbox</option>
            <option value="live">Canlı</option>
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <Text size="small" weight="plus">Sağlayıcı adresi</Text>
          <Text size="small" className="rounded-md border border-ui-border-base bg-ui-bg-subtle px-3 py-2">
            {provider.baseUrl || (provider.provider === "iyzico"
              ? mode === "test" ? "https://sandbox-api.iyzipay.com" : "https://api.iyzipay.com"
              : provider.provider === "paytr" ? "https://www.paytr.com" : "https://api.stripe.com")}
          </Text>
        </div>
      </div>

      {provider.webhookUrl ? (
        <div className="flex flex-col gap-2 rounded-md border border-ui-border-base bg-ui-bg-subtle p-3">
          <Text size="small" weight="plus">
            {provider.provider === "paytr" ? "PayTR paneline girilecek bildirim URL'si" : "iyzico callback URL'si (otomatik gönderilir)"}
          </Text>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all text-xs">{provider.webhookUrl}</code>
            <Button
              variant="secondary"
              size="small"
              onClick={() => navigator.clipboard.writeText(provider.webhookUrl || "")}
            >
              Kopyala
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {provider.credentialFields.map((field) => (
          <label key={field.key} className="flex flex-col gap-1">
            <Text size="small" weight="plus">{field.label}{field.required ? " *" : ""}</Text>
            <input
              type="password"
              autoComplete="new-password"
              value={credentials[field.key] || ""}
              placeholder={provider.hasSecret ? "Kayıtlı anahtar korunuyor; değiştirmek için yeni değer gir" : "Sağlayıcı panelinden aldığın bilgiyi gir"}
              onChange={(event) => setCredentials((current) => ({ ...current, [field.key]: event.target.value }))}
              className="h-9 rounded-md border border-ui-border-base bg-ui-bg-field px-3 text-sm"
            />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Text size="small" weight="plus">Ödeme kabulü</Text>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              disabled={!provider.adapterAvailable || !provider.hasSecret || (mode === "live" && !provider.liveAvailable && !enabled) || saveMutation.isPending}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            Bu sağlayıcıyı etkinleştir
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="small"
            isLoading={testMutation.isPending}
            disabled={!provider.hasSecret || saveMutation.isPending || !provider.adapterAvailable || (mode === "live" && !provider.liveAvailable)}
            onClick={() => testMutation.mutate()}
          >
            Bağlantıyı test et
          </Button>
          <Button
            size="small"
            isLoading={saveMutation.isPending}
            disabled={testMutation.isPending}
            onClick={save}
          >
            Ayarları kaydet
          </Button>
        </div>
      </div>

      {!provider.adapterAvailable ? (
        <div className="rounded-md border border-ui-border-base bg-ui-bg-subtle p-3">
          <Text size="small">
            Bu sağlayıcının mevcut Mercur eklentisi anahtarları sunucu başlangıcında okuyor. Dinamik adaptör tamamlanmadan buradan etkinleştirilmesine izin verilmiyor.
          </Text>
        </div>
      ) : null}
      {mode === "live" && !provider.liveAvailable && provider.liveBlockReason ? (
        <div className="rounded-md border border-ui-border-base bg-ui-bg-subtle p-3">
          <Text size="small">{provider.liveBlockReason}</Text>
        </div>
      ) : null}

      {provider.hasSecret ? (
        <Text size="xsmall" className="text-ui-fg-subtle">
          Gizli bilgiler kaydedildi; güvenlik nedeniyle tekrar gösterilmez. Yeni anahtar girmek mevcut kimlik bilgilerini değiştirir.
        </Text>
      ) : (
        <Text size="xsmall" className="text-ui-fg-subtle">
          Henüz kimlik bilgisi kaydedilmedi. İlk kayıtta tüm zorunlu alanlar doldurulmalıdır.
        </Text>
      )}
      {provider.lastTestedAt ? (
        <Text size="xsmall" className="text-ui-fg-muted">
          Son test: {new Date(provider.lastTestedAt).toLocaleString("tr-TR")}
        </Text>
      ) : null}
      {provider.lastTestMessage ? (
        <Text size="small" className="text-ui-fg-subtle">{provider.lastTestMessage}</Text>
      ) : null}
      {notice ? <Text size="small" className="text-ui-fg-subtle">{notice}</Text> : null}
      {credentialsChanged ? (
        <Text size="xsmall" className="text-ui-fg-muted">
          Anahtar değişikliği kaydedildiğinde sağlayıcı otomatik kapatılır ve yeniden test edilmesi gerekir.
        </Text>
      ) : null}
    </Container>
  )
}

const PaymentProvidersPage = () => {
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => sdk.client.fetch<ProviderResponse>("/admin/popitry/payment-providers"),
  })

  if (isLoading) {
    return (
      <div className="flex flex-col gap-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    )
  }

  if (error) {
    return (
      <Container>
        <Heading level="h2">Ödeme sağlayıcıları yüklenemedi</Heading>
        <Text className="text-ui-fg-subtle">{(error as Error).message}</Text>
      </Container>
    )
  }

  return (
    <div className="flex flex-col gap-y-4">
      <div className="flex flex-col gap-y-1">
        <Heading level="h1">Ödeme sağlayıcıları</Heading>
        <Text className="text-ui-fg-subtle">
          iyzico ve PayTR ayarlarını Mercury Admin içinden yönet. Önce test modunda kaydet ve bağlantıyı doğrula. Canlı ödeme, satıcı transferi ve hakediş mutabakatı da doğrulanana kadar kilitli kalır.
        </Text>
      </div>
      <Container>
        <Text size="small">
          API anahtarları AES-256-GCM ile şifrelenerek veritabanına kaydedilir. Anahtarlar tarayıcıya geri gönderilmez. Anahtar veya çalışma modu değiştiğinde sağlayıcı kapatılır ve yeniden test istenir.
        </Text>
      </Container>
      {!data?.encryptionReady ? (
        <Container>
          <Text size="small" className="text-ui-fg-error">
            Gizli anahtar kasası hazır değil. Sunucu ortamına POPITRY_INTEGRATION_ENCRYPTION_KEY eklenmeden ödeme sağlayıcı anahtarları kaydedilemez.
          </Text>
        </Container>
      ) : null}
      {(data?.providers || []).map((provider) => (
        <ProviderCard key={provider.provider} provider={provider} />
      ))}
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Ödeme sağlayıcıları",
})

export default PaymentProvidersPage
