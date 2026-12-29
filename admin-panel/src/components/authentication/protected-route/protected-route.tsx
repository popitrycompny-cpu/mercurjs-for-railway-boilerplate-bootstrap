import { Spinner } from "@medusajs/icons"
import { Button, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link, Navigate, Outlet, useLocation } from "react-router-dom"
import { useMe } from "../../../hooks/api/users"
import { adminAccessState } from "../../../lib/admin-access"
import { SearchProvider } from "../../../providers/search-provider"
import { SidebarProvider } from "../../../providers/sidebar-provider"

export const ProtectedRoute = () => {
  const { user, isPending, isFetching, error, refetch, dataUpdatedAt, errorUpdatedAt } = useMe()
  const location = useLocation()
  const { i18n } = useTranslation()
  const tr = i18n.language?.startsWith("tr")
  const state = adminAccessState({
    hasUser: Boolean(user),
    isPending: (isPending && isFetching) || (isFetching && (!user || Boolean(error))),
    error,
  })

  const formatCheckTime = (timestamp: number) => new Date(timestamp).toLocaleString(tr ? "tr-TR" : "en", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
  })
  const evidence = (
    <div className="flex flex-col gap-1 rounded-lg bg-ui-bg-subtle p-3 text-left text-xs text-ui-fg-subtle">
      {user && dataUpdatedAt > 0 ? <span>{tr ? "Son başarılı oturum kontrolü" : "Last successful session check"}: {formatCheckTime(dataUpdatedAt)}</span> : null}
      {errorUpdatedAt > 0 ? <span>{tr ? "Son başarısız deneme" : "Last failed check"}: {formatCheckTime(errorUpdatedAt)}</span> : null}
      {(!user || !dataUpdatedAt) && !errorUpdatedAt ? <span>{tr ? "Önceki doğrulanmış durum yok." : "No previous verified status."}</span> : null}
      <span>{tr ? "Oturum doğrulanana kadar yönetim alanı kapalı kalır." : "The workspace remains locked until the session is verified."}</span>
    </div>
  )

  if (state === "checking" || state === "unavailable") {
    const checking = state === "checking"
    return (
      <main className="flex min-h-screen items-center justify-center bg-ui-bg-subtle p-4 sm:p-8">
        <section className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-ui-border-base bg-ui-bg-base p-6 shadow-sm sm:p-8" role={checking ? "status" : "alert"} aria-live={checking ? "polite" : undefined}>
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ui-bg-inverted text-lg font-semibold text-ui-fg-on-inverted" aria-hidden="true">p</div>
            <div><Text weight="plus" size="large">Popitry</Text><Text size="xsmall" className="text-ui-fg-subtle">{tr ? "Yönetim merkezi" : "Administration"}</Text></div>
          </div>
          <div className="flex items-center gap-2 text-sm font-medium">
            {checking ? <Spinner className="text-ui-fg-interactive animate-spin" /> : <span className="size-2 rounded-full bg-red-500" aria-hidden="true" />}
            <span>{checking ? tr ? "Oturum kontrolü sürüyor" : "Session check in progress" : tr ? "Bağlantı doğrulanamadı" : "Connection not verified"}</span>
          </div>
          <div className="flex flex-col gap-2">
            <Heading>{checking ? tr ? "Yönetici oturumu kontrol ediliyor" : "Checking your admin session" : tr ? "Yönetim sunucusuna ulaşılamadı" : "Admin server is temporarily unavailable"}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {checking ? tr ? "Mevcut oturum doğrulanıyor. Sunucu başlatılıyorsa 150 saniyeye kadar beklenebilir." : "Checking your existing session. If the server is starting, the read can wait up to 150 seconds." : tr ? "Bu bir parola hatası olarak doğrulanmadı. Mevcut sunucu yanıt vermedi; bağlantıyı yeniden kontrol edebilirsin." : "This was not verified as a password error. The existing server did not respond; you can check the connection again."}
            </Text>
          </div>
          {evidence}
          {!checking ? <div className="flex flex-col gap-3">
            <Button onClick={() => void refetch()} className="w-full">{tr ? "Bağlantıyı tekrar dene" : "Retry connection"}</Button>
            <Link className="text-ui-fg-interactive text-center text-sm" to="/login" state={{ from: location }}>
              {tr ? "Farklı hesapla giriş ekranına git" : "Go to sign in with another account"}
            </Link>
          </div> : null}
        </section>
      </main>
    )
  }

  if (state === "sign-in") {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return (
    <SidebarProvider>
      <SearchProvider>
        <Outlet />
      </SearchProvider>
    </SidebarProvider>
  )
}
