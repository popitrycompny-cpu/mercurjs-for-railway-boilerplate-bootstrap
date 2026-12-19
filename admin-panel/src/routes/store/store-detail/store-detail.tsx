import { useEffect, useState } from "react"
import { useLoaderData } from "react-router-dom"
import { Badge, Container, Heading, Text } from "@medusajs/ui"

import { useStore } from "../../../hooks/api/store"
import { StoreGeneralSection } from "./components/store-general-section"
import { storeLoader } from "./loader"

import { SingleColumnPageSkeleton } from "../../../components/common/skeleton"
import { SingleColumnPage } from "../../../components/layout/pages"
import { useExtension } from "../../../providers/extension-provider"
import { StoreCurrencySection } from "./components/store-currency-section"

type ServiceState = "checking" | "online" | "offline"

const LEGACY_API = "https://popitry-production-mongo.onrender.com"
const configuredMercurApi = import.meta.env.VITE_MEDUSA_BACKEND_URL?.trim() || "https://popitry-mercur-api.onrender.com"
const MERCUR_API = configuredMercurApi.endsWith("/") ? configuredMercurApi.slice(0, -1) : configuredMercurApi

const ConnectionStatus = ({ label, url }: { label: string; url: string }) => {
  const [state, setState] = useState<ServiceState>("checking")
  const [checkedAt, setCheckedAt] = useState<string>("")

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 8000)

    fetch(`${url}/health/live`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Health check failed")
        return response.json()
      })
      .then((data) => {
        setState(data?.status === "ok" ? "online" : "offline")
        setCheckedAt(new Date().toLocaleTimeString("tr-TR"))
      })
      .catch(() => {
        setState("offline")
        setCheckedAt(new Date().toLocaleTimeString("tr-TR"))
      })
      .finally(() => window.clearTimeout(timer))

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [url])

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-ui-border-base border-t px-6 py-4">
      <div className="flex min-w-0 flex-col gap-y-1">
        <Text size="small" weight="plus">{label}</Text>
        <Text size="xsmall" className="text-ui-fg-muted break-all">{url}</Text>
      </div>
      <div className="flex items-center gap-2">
        <Badge color={state === "online" ? "green" : state === "offline" ? "red" : "orange"}>
          {state === "online" ? "Çevrimiçi" : state === "offline" ? "Bağlantı yok" : "Kontrol ediliyor"}
        </Badge>
        {checkedAt && <Text size="xsmall" className="text-ui-fg-muted">{checkedAt}</Text>}
      </div>
    </div>
  )
}

const PopitryConnections = () => (
  <Container className="divide-y p-0">
    <div className="px-6 py-4">
      <Heading level="h2">Popitry servis bağlantıları</Heading>
      <Text size="small" className="text-ui-fg-subtle mt-1">
        Yönetim API'si ve mevcut müşteri uygulamalarının kullandığı API için canlı erişim kontrolü.
      </Text>
    </div>
    <ConnectionStatus label="Mercury yönetim API'si" url={MERCUR_API} />
    <ConnectionStatus label="Popitry mevcut uygulama API'si" url={LEGACY_API} />
    <div className="flex flex-wrap gap-2 px-6 py-4">
      <a className="text-ui-fg-interactive text-sm underline" href={MERCUR_API + "/health"} target="_blank" rel="noreferrer">
        Mercury API durumunu aç
      </a>
      <a className="text-ui-fg-interactive text-sm underline" href={LEGACY_API + "/health"} target="_blank" rel="noreferrer">
        Popitry API durumunu aç
      </a>
    </div>
  </Container>
)

export const StoreDetail = () => {
  const initialData = useLoaderData() as Awaited<ReturnType<typeof storeLoader>>

  const { store, isPending, isError, error } = useStore(undefined, {
    initialData,
  })

  const { getWidgets } = useExtension()

  if (isPending || !store) {
    return <SingleColumnPageSkeleton sections={2} showJSON showMetadata />
  }

  if (isError) {
    throw error
  }

  return (
    <SingleColumnPage
      widgets={{
        before: getWidgets("store.details.before"),
        after: getWidgets("store.details.after"),
      }}
      data={store}
      hasOutlet
      showMetadata
      showJSON
    >
      <PopitryConnections />
      <StoreGeneralSection store={store} />
      <StoreCurrencySection store={store} />
    </SingleColumnPage>
  )
}
