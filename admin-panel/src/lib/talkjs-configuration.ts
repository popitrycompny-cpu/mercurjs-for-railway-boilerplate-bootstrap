export function talkJsAppId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Mesaj servisi geçerli bir yapılandırma yanıtı vermedi.")
  }
  const config = payload as { app_id?: unknown; message?: unknown }
  if (typeof config.message === "string" && config.message && !config.app_id) {
    throw new Error("Mesaj servisi yapılandırması okunamadı.")
  }
  if (config.app_id === undefined || config.app_id === null || config.app_id === "") return null
  if (typeof config.app_id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(config.app_id.trim())) {
    throw new Error("Mesaj servisinin App ID değeri geçersiz.")
  }
  return config.app_id.trim()
}
