export type MercuryHealth = {
  status: string
  service: string
  timestamp: string
}

const PAGES_ADMIN_ORIGIN = "https://popitry-mercur-admin.pages.dev"

// This is an existing Cloudflare Pages proxy; Render's direct health response
// does not allow the Pages admin's origin. Do not change Render CORS settings.
export function mercuryHealthUrl(origin: string, configuredBackend: string): string {
  if (origin === PAGES_ADMIN_ORIGIN) return PAGES_ADMIN_ORIGIN + "/api/health"
  return new URL(configuredBackend.replace(/\/+$/, "") + "/health", origin + "/").href
}

export async function readMercuryHealth(
  origin: string,
  configuredBackend: string,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<MercuryHealth> {
  const response = await request(mercuryHealthUrl(origin, configuredBackend), {
    method: "GET",
    headers: { accept: "application/json" },
    cache: "no-store",
    signal,
  })
  if (!response.ok) throw new Error(`Mercury API sağlık kontrolü başarısız (HTTP ${response.status}).`)
  const payload = await response.json()
  if (payload?.status !== "ok" || typeof payload?.service !== "string" || typeof payload?.timestamp !== "string") {
    throw new Error("Mercury API geçerli bir sağlık yanıtı vermedi.")
  }
  return payload
}
