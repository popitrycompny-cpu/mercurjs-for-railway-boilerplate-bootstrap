import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"

import { sdk } from "../../lib/client"

const CANVAS_URL = "https://fluttercanvas-studio.pages.dev"
const ADMINIUM_FUNCTION_URL = "https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api"
const ADMINIUM_PUBLISHABLE_KEY = "sb_publishable_BOcuwjz6IVhXDnEozivW7g__3ef4xFw"

type SsoResponse = {
  token?: string
  requires2FA?: boolean
  tempToken?: string
  message?: string
  expiresIn?: number
}

export const PopitryEditorPage = () => {
  // Do not mount the editor with an old browser-stored bearer token. Always
  // exchange the current Mercury admin session for a fresh short-lived SSO
  // token first; this prevents stale iframe sessions from showing a second
  // password form when the editor is reopened.
  const [token, setToken] = useState<string | null>(null)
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
        throw new Error(result.message || "Could not establish the Popitry administrator session.")
      }
      setToken(result.token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not establish a secure Popitry connection.")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (twoFactorToken || autoAttempted.current) return
    autoAttempted.current = true
    void connect()
  }, [twoFactorToken, connect])

  const submitTwoFactor = async () => {
    if (!twoFactorToken || !/^[0-9]{6}$/.test(twoFactorCode.trim())) {
      setError("Enter the six-digit verification code.")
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
        throw new Error(result?.message || "Two-factor verification failed.")
      }
      setToken(result.token)
      setTwoFactorToken("")
      setTwoFactorCode("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Verification could not be completed.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-92px)] flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">Popitry Visual Editor</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Edit the real customer experience, preview phone, tablet and web layouts, save drafts and publish changes.
          </Text>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="small" variant="secondary" asChild>
            <Link to="/popitry">Back to Control Center</Link>
          </Button>
          <Button size="small" variant="secondary" onClick={() => { setToken(null); void connect() }} isLoading={busy}>
            Refresh secure connection
          </Button>
        </div>
      </Container>

      {twoFactorToken ? (
        <Container className="flex max-w-xl flex-col gap-y-3 p-5">
          <Heading level="h2">Two-factor verification</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Enter the six-digit code from your Popitry administrator account.
          </Text>
          <input
            aria-label="Two-factor verification code"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            value={twoFactorCode}
            onChange={(event) => setTwoFactorCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            className="border-ui-border-base bg-ui-bg-field text-ui-fg-base focus:shadow-borders-focus h-9 max-w-[220px] rounded-md border px-3 outline-none"
            placeholder="000000"
          />
          <div className="flex gap-2">
            <Button size="small" onClick={() => void submitTwoFactor()} isLoading={busy}>Verify</Button>
            <Button size="small" variant="secondary" onClick={() => { setTwoFactorToken(""); setTwoFactorCode("") }}>Cancel</Button>
          </div>
          {error ? <Text size="small" className="text-ui-fg-error">{error}</Text> : null}
        </Container>
      ) : error ? (
        <Container className="flex flex-col gap-y-3 p-5">
          <Text className="text-ui-fg-error">{error}</Text>
          <div>
            <Button size="small" onClick={() => { setToken(null); void connect() }} isLoading={busy}>
              Retry secure connection
            </Button>
          </div>
        </Container>
      ) : token ? (
        <div className="min-h-[760px] flex-1 overflow-hidden rounded-lg border bg-white">
          <iframe
            key={token}
            title="Popitry customer experience visual editor"
            src={CANVAS_URL + "/#token=" + encodeURIComponent(token)}
            className="h-[calc(100vh-190px)] min-h-[760px] w-full bg-white"
            allow="clipboard-read; clipboard-write"
            referrerPolicy="strict-origin"
          />
        </div>
      ) : (
        <Container className="flex min-h-[420px] items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center gap-y-3 text-center">
            <Heading level="h2">Connecting securely</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Verifying your current Mercury administrator session. The editor will load the real Popitry screens when the secure connection is ready.
            </Text>
          </div>
        </Container>
      )}
    </div>
  )
}

export const Component = PopitryEditorPage

export default PopitryEditorPage
