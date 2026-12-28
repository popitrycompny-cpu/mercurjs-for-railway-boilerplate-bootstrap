import { Spinner } from "@medusajs/icons"
import { Button, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link, Navigate, Outlet, useLocation } from "react-router-dom"
import { useMe } from "../../../hooks/api/users"
import { adminAccessState } from "../../../lib/admin-access"
import { SearchProvider } from "../../../providers/search-provider"
import { SidebarProvider } from "../../../providers/sidebar-provider"

export const ProtectedRoute = () => {
  const { user, isPending, isFetching, error, refetch } = useMe()
  const location = useLocation()
  const { i18n } = useTranslation()
  const tr = i18n.language?.startsWith("tr")
  const state = adminAccessState({
    hasUser: Boolean(user),
    isPending: (isPending && isFetching) || (isFetching && (!user || Boolean(error))),
    error,
  })

  if (state === "checking") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center" role="status" aria-live="polite">
        <Spinner className="text-ui-fg-interactive animate-spin" />
        <Heading>{tr ? "Yönetici oturumu kontrol ediliyor" : "Checking your admin session"}</Heading>
        <Text size="small" className="text-ui-fg-subtle max-w-sm">
          {tr ? "Mevcut oturum doğrulanıyor. Sunucu başlatılıyorsa 105 saniyeye kadar beklenebilir." : "Checking your existing session. If the server is starting, the read can wait up to 105 seconds."}
        </Text>
      </div>
    )
  }

  if (state === "sign-in") {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Network failures, cold starts and malformed responses are not logout.
  // Never mount a protected route without a verified account.
  if (state === "unavailable") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
        <Heading>{tr ? "Yönetim sunucusuna ulaşılamadı" : "Admin server is temporarily unavailable"}</Heading>
        <Text size="small" className="text-ui-fg-subtle max-w-sm">
          {tr ? "Bu hata şifrenizin yanlış olduğunu göstermez. Sunucu henüz hazır olmayabilir; bağlantıyı bir kez daha deneyin." : "This does not mean your password is incorrect. The server may not be ready; try one more connection check."}
        </Text>
        <Button onClick={() => void refetch()}>{tr ? "Bağlantıyı tekrar dene" : "Retry connection"}</Button>
        <Link className="text-ui-fg-interactive text-sm" to="/login" state={{ from: location }}>
          {tr ? "Giriş ekranına git" : "Go to sign in"}
        </Link>
      </div>
    )
  }

  return (
    <SidebarProvider>
      <SearchProvider>
        <Outlet />
      </SearchProvider>
    </SidebarProvider>
  )
}
