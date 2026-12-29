export type MercuryHealth = {
  status: "ok"
  service: string
  timestamp: string
}

// Liveness is process identity only, never a durable queue or DB transaction proof.
export const MERCURY_LIVENESS_SCOPE = "Yalnızca süreç yanıtı; kalıcı kuyruk, kilit ve teslimat doğrulanmadı."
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
  if (response.status === 503 && response.headers.get("x-popitry-mercury-unready") === "1") {
    throw Object.assign(new Error("MERCURY_UPSTREAM_NOT_READY"), {status: 503})
  }
  if (!response.ok) throw new Error(`Mercury API sağlık kontrolü başarısız (HTTP ${response.status}).`)
  return validateMercuryLiveness(await response.json())
}

// A stale or wrong-service payload cannot establish this process's liveness.
// This changes a read-only status label, not authentication or access.
export function validateMercuryLiveness(payload: unknown, now = Date.now()): MercuryHealth {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) throw new Error("Yönetim API geçerli süreç yanıtı vermedi.")
  const value = payload as Record<string, unknown>
  if (value.status !== "ok" || value.service !== "popitry-mercur-api" || typeof value.timestamp !== "string") {
    throw new Error("Yönetim API kimliği veya süreç yanıtı doğrulanamadı.")
  }
  const stamp = Date.parse(value.timestamp)
  if (!Number.isFinite(stamp) || !Number.isFinite(now) || now - stamp > 180_000 || stamp - now > 60_000) {
    throw new Error("Yönetim API zaman bilgisi güncel değil. Cihaz saatini ve bağlantıyı kontrol et.")
  }
  return {status:"ok",service:"popitry-mercur-api",timestamp:value.timestamp}
}
