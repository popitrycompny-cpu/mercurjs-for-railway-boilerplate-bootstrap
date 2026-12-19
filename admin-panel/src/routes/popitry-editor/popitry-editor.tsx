import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"

import { sdk } from "../../lib/client"

const CANVAS_URL = "https://fluttercanvas-studio.pages.dev"
const SSO_STORAGE_KEY = "popitry_adminium_sso_token"

type SsoResponse = {
  token?: string
  message?: string
}

export const PopitryEditorPage = () => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(SSO_STORAGE_KEY)
    } catch {
      return null
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const connect = useCallback(async () => {
    setBusy(true)
    setError("")
    try {
      const result = await sdk.client.fetch<SsoResponse>("/admin/popitry/sso", {
        method: "POST",
      })
      if (!result.token) {
        throw new Error(result.message || "Popitry yönetici oturumu kurulamadı.")
      }
      window.sessionStorage.setItem(SSO_STORAGE_KEY, result.token)
      setToken(result.token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Güvenli Popitry bağlantısı kurulamadı.")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (!token) void connect()
  }, [token, connect])

  return (
    <div className="flex min-h-[calc(100vh-92px)] flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">Popitry Görsel Düzenleyici</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Gerçek müşteri uygulamasının ekranlarını düzenle, mobil/tablet/web önizlemesi yap, taslak kaydet ve yayınla.
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="small" variant="secondary" asChild>
            <Link to="/popitry">Yönetim merkezine dön</Link>
          </Button>
          <Button size="small" variant="secondary" onClick={() => void connect()} isLoading={busy}>
            Bağlantıyı yenile
          </Button>
        </div>
      </Container>

      {error ? (
        <Container className="flex flex-col gap-y-3 p-5">
          <Text className="text-ui-fg-error">{error}</Text>
          <div>
            <Button size="small" onClick={() => void connect()} isLoading={busy}>
              Yeniden bağlan
            </Button>
          </div>
        </Container>
      ) : token ? (
        <div className="min-h-[760px] flex-1 overflow-hidden rounded-lg border bg-white">
          <iframe
            key={token}
            title="Popitry gerçek ekran görsel düzenleyicisi"
            src={CANVAS_URL + "/#token=" + encodeURIComponent(token)}
            className="h-[calc(100vh-190px)] min-h-[760px] w-full bg-white"
            allow="clipboard-read; clipboard-write"
            referrerPolicy="strict-origin"
          />
        </div>
      ) : (
        <Container className="flex min-h-[420px] items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center gap-y-3 text-center">
            <Heading level="h2">Güvenli bağlantı kuruluyor</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Mercury yönetici oturumun doğrulanıyor. Editör açıldığında gerçek Popitry ekranları yüklenecek.
            </Text>
          </div>
        </Container>
      )}
    </div>
  )
}

export const Component = PopitryEditorPage

export default PopitryEditorPage
