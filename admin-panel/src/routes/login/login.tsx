import { zodResolver } from "@hookform/resolvers/zod"
import { Alert, Button, Heading, Hint, Input, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { Trans, useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate } from "react-router-dom"
import * as z from "zod"

import { Form } from "../../components/common/form"
import { useSignInWithEmailPass } from "../../hooks/api"
import { classifyAdminLoginError, MERCURY_READ_DEADLINE_MS, withAdminAvailabilityRead } from "../../lib/admin-access"
import { backendUrl } from "../../lib/client"
import { readMercuryHealth } from "../../lib/mercury-health"
import { useExtension } from "../../providers/extension-provider"

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
})

export const Login = () => {
  const { t, i18n } = useTranslation()
  const tr = i18n.language?.startsWith("tr")
  const [checkingHealth, setCheckingHealth] = useState(false)
  const [healthMessage, setHealthMessage] = useState("")
  const [slowLogin, setSlowLogin] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { getWidgets } = useExtension()

  const from = location.state?.from?.pathname || "/popitry"

  const form = useForm<z.infer<typeof LoginSchema>>({
    resolver: zodResolver(LoginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  })

  const { mutateAsync, isPending } = useSignInWithEmailPass()

  useEffect(() => {
    setSlowLogin(false)
    if (!isPending) return
    const timer = setTimeout(() => setSlowLogin(true), 30_000)
    return () => clearTimeout(timer)
  }, [isPending])

  const checkConnection = async () => {
    setCheckingHealth(true)
    setHealthMessage(tr ? "Bağlantı kontrol ediliyor. Sunucu başlatılıyorsa 150 saniyeye kadar beklenebilir." : "Checking the connection. A starting server may take up to the 150-second read deadline.")
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), MERCURY_READ_DEADLINE_MS)
    try {
      await withAdminAvailabilityRead(() => readMercuryHealth(window.location.origin, backendUrl, controller.signal), controller.signal)
      setHealthMessage(tr ? "Sunucu yanıt veriyor. Giriş yapmayı deneyebilirsiniz." : "The server is responding. You can try signing in.")
    } catch {
      setHealthMessage(tr ? "Sunucu yanıt vermedi. Sunucunun başlatılması uzun sürebilir; bağlantıyı bir kez daha kontrol edin." : "The server did not respond. Startup may take longer; try one more connection check.")
    } finally {
      clearTimeout(timer)
      setCheckingHealth(false)
    }
  }

  const handleSubmit = form.handleSubmit(async ({ email, password }) => {
    form.clearErrors("root.serverError")
    try {
      await mutateAsync({ email, password })
      navigate(from, { replace: true })
    } catch (error) {
      const kind = classifyAdminLoginError(error)
      if (kind === "credentials") {
        form.setError("email", {
          type: "manual",
          message: tr ? "E-posta veya şifre hatalı." : "Invalid email or password.",
        })
        return
      }
      const message = kind === "forbidden"
        ? (tr ? "Bu hesabın yönetim paneline erişim yetkisi yok." : "This account does not have permission to access the admin.")
        : kind === "rate-limited"
          ? (tr ? "Çok fazla giriş denemesi yapıldı. Lütfen biraz bekleyin." : "Too many login attempts. Please wait.")
          : kind === "rejected"
            ? (tr ? "Giriş isteği kabul edilmedi. Bilgilerinizi kontrol edin." : "The login request was rejected. Please check your details.")
            : (tr ? "Yönetim sunucusu henüz yanıt vermiyor. Şifreniz doğrulanamadı; sunucu bağlantısını kontrol edip yeniden deneyin." : "The admin server is not responding yet. Your password could not be verified; check the connection and retry.")
      form.setError("root.serverError", { type: "manual", message })
    }
  })

  const serverError = form.formState.errors?.root?.serverError?.message
  const validationError =
    form.formState.errors.email?.message ||
    form.formState.errors.password?.message

  return (
    <div className="bg-ui-bg-subtle flex min-h-dvh w-dvw items-center justify-center">
      <div className="m-4 flex w-full max-w-[280px] flex-col items-center">
        <div aria-hidden="true" className="mb-4 flex h-[50px] w-[50px] items-center justify-center rounded-xl bg-neutral-900 text-2xl font-bold text-white shadow-sm">P</div>
        <div className="mb-4 flex flex-col items-center">
          <Heading>Popitry {tr ? "Yönetim" : "Admin"}</Heading>
          <Text size="small" className="text-ui-fg-subtle text-center">
            {t("login.hint")}
          </Text>
        </div>
        <div className="flex w-full flex-col gap-y-3">
          {getWidgets("login.before").map((Component, i) => {
            return <Component key={i} />
          })}
          <Form {...form}>
            <form
              onSubmit={handleSubmit}
              className="flex w-full flex-col gap-y-6"
            >
              <div className="flex flex-col gap-y-1">
                <Form.Field
                  control={form.control}
                  name="email"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Control>
                          <Input
                            autoComplete="email"
                            {...field}
                            className="bg-ui-bg-field-component"
                            placeholder={t("fields.email")}
                          />
                        </Form.Control>
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="password"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label>{}</Form.Label>
                        <Form.Control>
                          <Input
                            type="password"
                            autoComplete="current-password"
                            {...field}
                            className="bg-ui-bg-field-component"
                            placeholder={t("fields.password")}
                          />
                        </Form.Control>
                      </Form.Item>
                    )
                  }}
                />
              </div>
              {validationError && (
                <div className="text-center">
                  <Hint className="inline-flex" variant={"error"}>
                    {validationError}
                  </Hint>
                </div>
              )}
              {serverError && (
                <Alert
                  className="bg-ui-bg-base items-center p-2"
                  dismissible
                  variant="error"
                >
                  {serverError}
                </Alert>
              )}
              <Button className="w-full" type="submit" isLoading={isPending} disabled={isPending}>
                {t("actions.continueWithEmail")}
              </Button>
              {isPending && (
                <Text size="small" className="text-ui-fg-subtle text-center" role="status" aria-live="polite">
                  {tr ? "Giriş isteğiniz işleniyor. Sunucu uyanıyorsa bekleme süresi uzayabilir; giriş düğmesine tekrar basmayın." : "Your sign-in request is in progress. A waking server may take longer; please do not submit again."}
                </Text>
              )}
              {isPending && slowLogin && (
                <div className="flex flex-col gap-2 text-center" role="status">
                  <Text size="small" className="text-ui-fg-subtle">
                    {tr ? "Sunucu henüz giriş yanıtı vermedi. Beklemeye devam edebilir veya sayfayı yenileyebilirsiniz. İkinci bir istek otomatik gönderilmez." : "The server has not answered your sign-in yet. You can keep waiting or reload the page. No second request is sent automatically."}
                  </Text>
                  <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
                    {tr ? "Sayfayı yenile" : "Reload page"}
                  </Button>
                </div>
              )}
              <Button type="button" variant="secondary" className="w-full" onClick={() => void checkConnection()} isLoading={checkingHealth} disabled={checkingHealth || isPending}>
                {tr ? "Sunucu bağlantısını kontrol et" : "Check server connection"}
              </Button>
              {healthMessage && (
                <Text size="small" className="text-ui-fg-subtle text-center" role="status" aria-live="polite">{healthMessage}</Text>
              )}
            </form>
          </Form>
          {getWidgets("login.after").map((Component, i) => {
            return <Component key={i} />
          })}
        </div>
        <span className="text-ui-fg-muted txt-small my-6">
          <Trans
            i18nKey="login.forgotPassword"
            components={[
              <Link
                key="reset-password-link"
                to="/reset-password"
                className="text-ui-fg-interactive transition-fg hover:text-ui-fg-interactive-hover focus-visible:text-ui-fg-interactive-hover font-medium outline-none"
              />,
            ]}
          />
        </span>
      </div>
    </div>
  )
}
