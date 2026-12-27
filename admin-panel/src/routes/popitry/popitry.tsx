import { Badge, Button, Container, Heading, Text } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"

import { sdk } from "../../lib/client"

type ProviderKey = "iyzico" | "paytr" | "stripe"
type Mode = "test" | "live"

type ProviderInfo = {
  provider: ProviderKey
  name: string
  medusaProviderId: string
  enabled: boolean
  mode: Mode
  baseUrl: string | null
  publicConfig: Record<string, unknown>
  hasSecret: boolean
  lastTestStatus: string
  lastTestMessage: string | null
  lastTestedAt: string | null
  version: number
}

type ProviderList = { providers: ProviderInfo[] }
type TestResult = {
  provider: ProviderKey
  status: string
  message?: string
  callbackUrl?: string
  checkoutUrl?: string
  testRef?: string
}

const PROVIDERS: Array<{ id: ProviderKey; name: string; description: string }> = [
  { id: "iyzico", name: "iyzico", description: "Türkiye kart ödemeleri ve Checkout Form" },
  { id: "paytr", name: "PayTR", description: "Türkiye kart ödemeleri ve güvenli ödeme sayfası" },
  { id: "stripe", name: "Stripe", description: "Payment Intents ve imzalı webhook doğrulaması" },
]

const FIELDS: Record<ProviderKey, Array<{ key: string; label: string; secret: boolean; placeholder: string }>> = {
  iyzico: [
    { key: "apiKey", label: "API anahtarı", secret: true, placeholder: "iyzico API key" },
    { key: "secretKey", label: "Gizli anahtar", secret: true, placeholder: "iyzico secret key" },
  ],
  paytr: [
    { key: "merchantId", label: "Merchant ID", secret: false, placeholder: "PayTR merchant ID" },
    { key: "merchantKey", label: "Merchant key", secret: true, placeholder: "PayTR merchant key" },
    { key: "merchantSalt", label: "Merchant salt", secret: true, placeholder: "PayTR merchant salt" },
  ],
  stripe: [
    { key: "secretKey", label: "Secret key", secret: true, placeholder: "sk_test_… / sk_live_…" },
    { key: "publishableKey", label: "Publishable key", secret: false, placeholder: "pk_test_… / pk_live_…" },
    { key: "webhookSecret", label: "Webhook signing secret", secret: true, placeholder: "whsec_…" },
  ],
}

function statusLabel(status?: string) {
  switch (status) {
    case "connection_verified": return "Bağlantı doğrulandı"
    case "test_payment_verified": return "Test ödemesi doğrulandı"
    case "webhook_verified": return "Webhook imzası doğrulandı"
    case "failed": return "Test başarısız"
    default: return "Henüz test edilmedi"
  }
}

function formatDate(value?: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("tr-TR")
}

export default function PopitryControlPage() {
  const queryClient = useQueryClient()
  const [provider, setProvider] = useState<ProviderKey>("iyzico")
  const [mode, setMode] = useState<Mode>("test")
  const [credentials, setCredentials] = useState<Record<string, string>>({})
  const [enabled, setEnabled] = useState(false)
  const [message, setMessage] = useState("")
  const [testResult, setTestResult] = useState<TestResult | null>(null)

  const providersQuery = useQuery({
    queryKey: ["popitry-payment-providers"],
    queryFn: () => sdk.client.fetch<ProviderList>("/admin/popitry/payment-providers"),
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const selected = useMemo(
    () => providersQuery.data?.providers.find((item) => item.provider === provider && item.mode === mode),
    [providersQuery.data, provider, mode],
  )

  useEffect(() => {
    setEnabled(Boolean(selected?.enabled))
  }, [selected?.provider, selected?.mode, selected?.enabled])

  const saveMutation = useMutation({
    mutationFn: (payload: { provider: ProviderKey; mode: Mode; enabled: boolean; credentials: Record<string, string> }) =>
      sdk.client.fetch<{ message: string }>("/admin/popitry/payment-providers", { method: "POST", body: payload }),
    onSuccess: async (result) => {
      setCredentials({})
      setMessage(result.message || "Ödeme sağlayıcısı kaydedildi.")
      await queryClient.invalidateQueries({ queryKey: ["popitry-payment-providers"] })
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Ayarlar kaydedilemedi."),
  })

  const testMutation = useMutation({
    mutationFn: (payload: { provider: ProviderKey; mode: Mode }) =>
      sdk.client.fetch<TestResult>("/admin/popitry/payment-providers/test", { method: "POST", body: payload }),
    onSuccess: async (result) => {
      setTestResult(result)
      setMessage(result.message || "Sağlayıcı testi başlatıldı.")
      await queryClient.invalidateQueries({ queryKey: ["popitry-payment-providers"] })
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Sağlayıcı testi başarısız."),
  })

  const save = () => {
    setMessage("")
    setTestResult(null)
    const cleanCredentials = Object.fromEntries(
      Object.entries(credentials).map(([key, value]) => [key, value.trim()]).filter(([, value]) => Boolean(value)),
    )
    saveMutation.mutate({ provider, mode, enabled, credentials: cleanCredentials })
  }

  const test = () => {
    setMessage("")
    setTestResult(null)
    testMutation.mutate({ provider, mode })
  }

  const chooseProvider = (next: ProviderKey) => {
    setProvider(next)
    setCredentials({})
    setTestResult(null)
    setMessage("")
  }

  const chooseMode = (next: Mode) => {
    setMode(next)
    setCredentials({})
    setTestResult(null)
    setMessage("")
  }

  const fields = FIELDS[provider]
  const credentialsEntered = fields.every((field) => Boolean(credentials[field.key]?.trim()))
  const canTest = Boolean(selected?.hasSecret) && !credentialsEntered && !saveMutation.isPending && !testMutation.isPending
  const canSave = Boolean(selected?.hasSecret || credentialsEntered) && !saveMutation.isPending

  return (
    <Container className="flex flex-col gap-6 py-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Heading level="h1">Popitry Kontrol Merkezi</Heading>
          <Badge color="green">Mercury Admin</Badge>
        </div>
        <Text className="text-ui-fg-subtle">
          Ödeme sağlayıcılarını, test/canlı kimlik bilgilerini ve bağlantı doğrulamalarını tek yönetim merkezinden yönetin.
        </Text>
      </div>

      {providersQuery.isError && (
        <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-4">
          <Text weight="plus">Mercury Admin API bağlantısı kurulamadı.</Text>
          <Text size="small" className="text-ui-fg-subtle">
            Yönetici oturumunuzun açık olduğunu ve Popitry ödeme sağlayıcıları migration'ının uygulandığını kontrol edin.
          </Text>
          <Button variant="secondary" size="small" onClick={() => providersQuery.refetch()}>Yeniden dene</Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {PROVIDERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => chooseProvider(item.id)}
            className={`rounded-xl border p-4 text-left transition-colors ${provider === item.id ? "border-ui-border-interactive bg-ui-bg-subtle" : "border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-subtle"}`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <Text weight="plus">{item.name}</Text>
              {providersQuery.data?.providers.some((row) => row.provider === item.id && row.enabled) && <Badge color="green">Etkin</Badge>}
            </div>
            <Text size="small" className="text-ui-fg-subtle">{item.description}</Text>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-xl border border-ui-border-base bg-ui-bg-base p-5">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
            <div>
              <Heading level="h2">{PROVIDERS.find((item) => item.id === provider)?.name} ayarları</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                Test ve canlı anahtarları birbirinden ayrı saklanır. Anahtarlar tekrar okunamaz.
              </Text>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-ui-border-base p-1">
              <Button size="small" variant={mode === "test" ? "primary" : "transparent"} onClick={() => chooseMode("test")}>Test</Button>
              <Button size="small" variant={mode === "live" ? "primary" : "transparent"} onClick={() => chooseMode("live")}>Canlı</Button>
            </div>
          </div>

          <div className="mb-5 flex items-center justify-between rounded-lg bg-ui-bg-subtle p-4">
            <div>
              <Text weight="plus">Bu modda ödeme kabul et</Text>
              <Text size="small" className="text-ui-fg-subtle">
                Bir sağlayıcının aynı anda yalnızca bir modu etkin olabilir.
              </Text>
            </div>
            <input
              aria-label="Ödeme sağlayıcısını etkinleştir"
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              className="h-5 w-5 accent-ui-fg-interactive"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {fields.map((field) => (
              <label key={field.key} className="flex flex-col gap-2">
                <Text size="small" weight="plus">{field.label}</Text>
                <input
                  type={field.secret ? "password" : "text"}
                  autoComplete="off"
                  value={credentials[field.key] || ""}
                  onChange={(event) => setCredentials((current) => ({ ...current, [field.key]: event.target.value }))}
                  placeholder={selected?.hasSecret ? "Kayıtlı. Değiştirmek için yeni değer girin." : field.placeholder}
                  className="h-10 rounded-lg border border-ui-border-base bg-ui-bg-field px-3 text-sm outline-none focus:border-ui-border-interactive"
                />
              </label>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={save} isLoading={saveMutation.isPending} disabled={!canSave}>
              Ayarları kaydet
            </Button>
            <Button variant="secondary" onClick={test} isLoading={testMutation.isPending} disabled={!canTest}>
              Bağlantıyı / ödemeyi test et
            </Button>
            <Button variant="transparent" onClick={() => providersQuery.refetch()} disabled={providersQuery.isFetching}>
              Yenile
            </Button>
          </div>

          {message && (
            <div className="mt-4 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-3">
              <Text size="small">{message}</Text>
            </div>
          )}

          {testResult && (
            <div className="mt-4 flex flex-col gap-3 rounded-lg border border-ui-border-base p-4">
              <div className="flex items-center gap-2">
                <Badge color={testResult.status === "connection_verified" ? "green" : "orange"}>{statusLabel(testResult.status)}</Badge>
                <Text size="small">{testResult.message}</Text>
              </div>
              {testResult.checkoutUrl && (
                <a href={testResult.checkoutUrl} target="_blank" rel="noreferrer" className="text-ui-fg-interactive text-sm underline">
                  1,00 TL test ödemesini aç
                </a>
              )}
              {testResult.callbackUrl && (
                <div className="break-all rounded-md bg-ui-bg-subtle p-3">
                  <Text size="xsmall" weight="plus">Webhook / callback adresi</Text>
                  <Text size="small">{testResult.callbackUrl}</Text>
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <div className="rounded-xl border border-ui-border-base bg-ui-bg-base p-5">
            <Heading level="h2">Durum</Heading>
            <div className="mt-4 flex items-center justify-between gap-3">
              <Text size="small" className="text-ui-fg-subtle">Yapılandırma</Text>
              <Badge color={selected?.hasSecret ? "green" : "grey"}>{selected?.hasSecret ? "Anahtar kayıtlı" : "Eksik"}</Badge>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <Text size="small" className="text-ui-fg-subtle">Test sonucu</Text>
              <Badge color={["connection_verified", "test_payment_verified", "webhook_verified"].includes(selected?.lastTestStatus || "") ? "green" : selected?.lastTestStatus === "failed" ? "red" : "grey"}>
                {statusLabel(selected?.lastTestStatus)}
              </Badge>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <Text size="small" className="text-ui-fg-subtle">Ödeme durumu</Text>
              <Badge color={selected?.enabled ? "green" : "grey"}>{selected?.enabled ? "Etkin" : "Kapalı"}</Badge>
            </div>
            <div className="mt-4 border-t border-ui-border-base pt-4">
              <Text size="xsmall" className="text-ui-fg-subtle">Son doğrulama: {formatDate(selected?.lastTestedAt)}</Text>
              <Text size="xsmall" className="mt-2 break-all text-ui-fg-subtle">Storefront provider ID: {selected?.medusaProviderId || "—"}</Text>
              {selected?.lastTestMessage && <Text size="small" className="mt-3">{selected.lastTestMessage}</Text>}
            </div>
          </div>

          <div className="rounded-xl border border-ui-border-base bg-ui-bg-subtle p-5">
            <Heading level="h2">Güvenlik ve canlıya geçiş</Heading>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ui-fg-subtle">
              <li>API anahtarları AES-256-GCM ile sunucuda şifrelenir.</li>
              <li>Gizli anahtarlar Mercury Admin ekranına geri gönderilmez.</li>
              <li>Test ve canlı modlarının kimlik bilgileri ayrıdır.</li>
              <li>Canlı mod, gerçek sağlayıcı doğrulaması tamamlanmadan açılamaz.</li>
              <li>Ödeme sonucu yalnızca imzalı sağlayıcı bildirimi veya sunucu doğrulamasıyla kesinleşir.</li>
            </ul>
          </div>
        </aside>
      </div>
    </Container>
  )
}
