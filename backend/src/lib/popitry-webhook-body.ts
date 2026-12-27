export function parsePopitryWebhookBody(data: unknown, rawData: unknown, headers?: Record<string, unknown>): Record<string, unknown> {
  if (data && typeof data === "object" && !Buffer.isBuffer(data) && !ArrayBuffer.isView(data) && !Array.isArray(data)) {
    return data as Record<string, unknown>
  }
  const rawValue = Buffer.isBuffer(data) || typeof data === "string" ? data : rawData
  const raw = Buffer.isBuffer(rawValue)
    ? rawValue
    : typeof rawValue === "string"
      ? Buffer.from(rawValue, "utf8")
      : Buffer.from("")
  const source = raw.toString("utf8")
  const contentType = String(headers?.["content-type"] || headers?.["Content-Type"] || "").toLowerCase()
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(source).entries())
  }
  try {
    const parsed = JSON.parse(source)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}
