import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"

import { sdk } from "../../lib/client"

const CANVAS_URL = "https://fluttercanvas-studio.pages.dev"
const ADMINIUM_FUNCTION_URL = "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api"
const ADMINIUM_PUBLISHABLE_KEY = "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"
const SSO_STORAGE_KEY = "popitry_adminium_sso_token"

type SsoResponse = {
  token?: string
  requires2FA?: boolean
  tempToken?: string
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
  const autoAttempted = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [twoFactorToken, setTwoFactorToken] = useState("")
  const [twoFactorCode, setTwoFactorCode] = useState("")

  const connect = useCallback(async () => {
    setBusy(true)
    setError("")
    try {
      const result = await sdk.client.fetch<SsoResponse>("/admin/popitry/sso", {
        method: "POST",
      })
      if (result.requires2FA && result.tempToken) {
        setTwoFactorToken(result.tempToken)
        setTwoFactorCode("")
        return
      }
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
    if (token || twoFactorToken || autoAttempted.current) return
    autoAttempted.current = true
    void connect()
  }, [token, twoFactorToken, connect])

  const submitTwoFactor = async () => {
    if (!twoFactorToken || !/^[0-9]{6}$/.test(twoFactorCode.trim())) {
      setError("Altı haneli doğrulama kodunu gir.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const response = await fetch(ADMINIUM_FUNCTION_URL + "/api/auth/login/2fa", {
        method: "POST",
        headers: {
          apikey: ADMINIUM_PUBLISHABLE_KEY,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ tempToken: twoFactorToken, code: twoFactorCode.trim() }),
      })
      const result = await response.json()
      if (!response.ok || !result.token) {
        throw new Error(result?.message || "İki aşamalı doğrulama başarısız.")
      }
      window.sessionStorage.setItem(SSO_STORAGE_KEY, result.token)
      setToken(result.token)
      setTwoFactorToken("")
      setTwoFactorCode("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Doğrulama tamamlanamadı.")
    } finally {
      setBusy(false)
    }
  }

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

      {twoFactorToken ? (
        <Container className="flex max-w-xl flex-col gap-y-3 p-5">
          <Heading level="h2">İki aşamalı doğrulama</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Popitry yönetici hesabındaki 6 haneli doğrulama kodunu gir.
          </Text>
          <input
            aria-label="İki aşamalı doğrulama kodu"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            value={twoFactorCode}
            onChange={(event) => setTwoFactorCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            className="border-ui-border-base bg-ui-bg-field text-ui-fg-base focus:shadow-borders-focus h-9 max-w-[220px] rounded-md border px-3 outline-none"
            placeholder="000000"
          />
          <div className="flex gap-2">
            <Button size="small" onClick={() => void submitTwoFactor()} isLoading={busy}>Doğrula</Button>
            <Button size="small" variant="secondary" onClick={() => { setTwoFactorToken(""); setTwoFactorCode(""); }}>İptal</Button>
          </div>
          {error ? <Text size="small" className="text-ui-fg-error">{error}</Text> : null}
        </Container>
      ) : error ? (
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
