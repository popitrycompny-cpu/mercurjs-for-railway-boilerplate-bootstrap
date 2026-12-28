type RecordValue = Record<string, unknown>
type Readiness = { color: "grey" | "green" | "red"; label: string; detail: string }

function record(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {}
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

function configured(row: RecordValue): boolean {
  return row.enabled === true && (row.has_secret === true || row.auth_type === "none") &&
    nonempty(row.base_url) && nonempty(row.model)
}

function timestamp(value: unknown): number {
  return nonempty(value) ? Date.parse(value) : NaN
}

// Test results are from a provider HTTP GET, not a model inference or a
// successful checkout/customer AI flow. Older tests cannot prove new settings.
export function describePopiReadiness(value: unknown): Readiness {
  const row = record(value)
  if (!row.enabled) return { color: "grey", label: "AI sağlayıcısı bekleniyor", detail: "Etkin sağlayıcı kaydı yok." }
  if (!configured(row)) return { color: "grey", label: "Yapılandırma eksik", detail: "API adresi, model veya gerekli anahtar eksik." }
  if (!nonempty(row.last_test_status)) return { color: "grey", label: "Yapılandırıldı · test edilmedi", detail: "Kayıt mevcut; sağlayıcı bağlantısı ve sohbet henüz doğrulanmadı." }
  const tested = timestamp(row.last_tested_at)
  const updated = timestamp(row.updated_at)
  if (!Number.isFinite(tested) || !Number.isFinite(updated) || tested < updated) {
    return { color: "grey", label: "Önceki test · güncel değil", detail: "Önceki sonuç bu yapılandırmayı doğrulamaz." }
  }
  if (row.last_test_status === "ok") return { color: "green", label: "Sağlayıcı HTTP testi başarılı", detail: "Yalnızca sağlayıcı HTTP erişimi doğrulandı; model ve sohbet çalışması ayrıca doğrulanmalı." }
  if (row.last_test_status === "error") return { color: "red", label: "Sağlayıcı testi başarısız", detail: "Son kayıtlı bağlantı testi hata verdi." }
  return { color: "grey", label: "Test sonucu doğrulanamadı", detail: "Bilinmeyen test durumu; model veya sohbet başarısı çıkarılamaz." }
}

export function requirePopiSave(value: unknown): string {
  const response = record(value)
  const row = record(response.integration)
  if (response.success !== true || row.integration_key !== "popi" || !configured(row)) {
    throw new Error("Popi AI kaydı doğrulanamadı. Tekrar kaydetmeden önce entegrasyon listesini yenile.")
  }
  return "Popi AI yapılandırması kaydedildi. Bağlantı ve sohbet henüz doğrulanmadı."
}

export function describePopiTest(value: unknown): string {
  if (record(value).success !== true) throw new Error("Sağlayıcı bağlantı testi doğrulanamadı.")
  return "Sağlayıcı HTTP testi başarılı; model ve sohbet çalışması ayrıca doğrulanmalı."
}

export function requirePopiReply(value: unknown): string {
  const response = record(value)
  if (response.success !== true || !nonempty(response.content)) throw new Error("Popi AI geçerli bir yanıt döndürmedi.")
  return response.content.trim()
}
