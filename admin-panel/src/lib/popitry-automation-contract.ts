// Current API row/run evidence does not prove atomic dispatch, persistent queue,
// deduplication, restart recovery or notification delivery. Keep this distinct.
export const AUTOMATION_DELIVERY_EVIDENCE = {
  label: "Kalıcı otomasyon teslimatı doğrulanmadı",
  detail: "Mevcut Commerce/Adminium tetikleyicileri uygulama içi bildirim ve çalışma kaydı oluşturmayı dener. Bu kayıtlar tek başına kayıpsız, tekrar güvenli veya yeniden başlatma sonrası teslimatı kanıtlamaz.",
} as const

// Exact currently wired automatic events, not hypothetical workflows.
// Commerce dispatches order.created. Mercury Adminium dispatches the other
// order status events only when its own order-status endpoint changes status.
export const AUTOMATION_TRIGGER_LABELS = {
  "order.created": "Commerce API • yeni sipariş oluşturuldu",
  "order.status_changed": "Mercury Admin • sipariş durumu değişti",
  "order.status.pending": "Mercury Admin • sipariş beklemeye alındı",
  "order.status.processing": "Mercury Admin • sipariş hazırlanıyor",
  "order.status.shipped": "Mercury Admin • sipariş kargoya verildi",
  "order.status.delivered": "Mercury Admin • sipariş teslim edildi",
  "order.status.cancelled": "Mercury Admin • sipariş iptal edildi",
} as const

const NOTIFICATION_ACTIONS = new Set(["notify_admin", "notification.create", "send.notification"])
type Flow = { trigger: string; action: string; isActive: boolean }
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {}
}

export function automationTriggerLabel(trigger: string): string | null {
  return Object.prototype.hasOwnProperty.call(AUTOMATION_TRIGGER_LABELS, trigger)
    ? AUTOMATION_TRIGGER_LABELS[trigger as keyof typeof AUTOMATION_TRIGGER_LABELS] : null
}

export function supportsAutomaticNotification(flow: Flow): boolean {
  return automationTriggerLabel(flow.trigger) !== null
    && NOTIFICATION_ACTIONS.has(flow.action.toLowerCase())
}

// An unreadable/failed API result is not an empty registry or run history.
export function readAutomationRows<T>(payload: unknown): T[] {
  const response = object(payload)
  if (response.success !== true || !Array.isArray(response.data)
      || response.data.some(row => typeof object(row).id !== "string")) {
    throw new Error("Otomasyon API yanıtı doğrulanamadı.")
  }
  return response.data as T[]
}

export function readAutomationFlows<T extends Flow>(payload: unknown): T[] {
  const rows = readAutomationRows<T>(payload)
  if (rows.some(row => typeof row.trigger !== "string" || typeof row.action !== "string" ||
    typeof row.isActive !== "boolean" || typeof object(row).name !== "string" ||
    typeof object(row).executionCount !== "number" || !Number.isSafeInteger(object(row).executionCount) ||
    Number(object(row).executionCount) < 0)) {
    throw new Error("İş akışı kaydı doğrulanamadı.")
  }
  return rows
}

export function readAutomationRuns<T>(payload: unknown): T[] {
  const rows = readAutomationRows<T>(payload)
  if (rows.some(row => {
    const run = object(row)
    return typeof run.status !== "string" || typeof run.trigger !== "string" ||
      typeof run.started_at !== "string"
  })) {
    throw new Error("Çalışma geçmişi doğrulanamadı.")
  }
  return rows
}

export function summarizeAutomationRegistry(flows: readonly Flow[]) {
  return {
    configured: flows.length,
    enabled: flows.filter(flow => flow.isActive === true).length,
    enabledWired: flows.filter(flow => flow.isActive === true && supportsAutomaticNotification(flow)).length,
  }
}

export function describeManualAutomationResult(payload: unknown): string {
  const response = object(payload), data = object(response.data), output = object(data.output)
  const count = output.notifiedAdmins
  if (response.success === true && data.status === "success" &&
      typeof count === "number" && Number.isInteger(count) && count >= 0) {
    return count === 0
      ? "Sunucunun bildirdiği sonuç: alıcı yok; 0 bildirim kaydedildi."
      : `Sunucunun bildirdiği sonuç: ${count} yönetici bildirimi kaydedildi. Çalışma geçmişini kontrol et; kalıcı teslimat doğrulanmadı.`
  }
  if (data.status === "skipped") return "Akış çalıştırılmadı (atlandı)."
  if (data.status === "failed") return "Akış başarısız: " + (typeof data.error === "string" ? data.error : "neden doğrulanamadı.")
  return "Çalıştırma sonucu doğrulanamadı. Tekrar göndermeden önce çalışma geçmişini kontrol et."
}
