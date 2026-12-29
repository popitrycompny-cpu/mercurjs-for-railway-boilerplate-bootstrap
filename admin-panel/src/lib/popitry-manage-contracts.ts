// Narrow v82 API response contracts: distinguish a confirmed state from an
// ambiguous/malformed HTTP success. No provider calls or writes here.
type Dict = Record<string, unknown>
const obj = (value: unknown): Dict | null => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Dict : null
function rowId(row: Dict | null): string | null {
  if (!row) return null
  const primary = row.id, alias = row._id
  if (typeof primary === "string" && primary && typeof alias === "string" && alias && primary !== alias) return null
  const id = primary ?? alias
  return typeof id === "string" && id.trim() ? id : null
}
function sameNumber(value: unknown, expected: unknown) {
  if (expected === null) return value === null
  if (typeof expected !== "number" || !Number.isFinite(expected)) return false
  return (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number(value) === expected
}
export function pageWindow(value: unknown, requestedPage: number, requestedLimit: number) {
  const data = obj(value)
  if (!data || data.success === false || !Array.isArray(data.data) || data.data.length > requestedLimit ||
    !Number.isSafeInteger(data.total) || Number(data.total) < 0 || Number(data.total) > 1000 ||
    !Number.isSafeInteger(requestedPage) || requestedPage < 1 ||
    !Number.isSafeInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100 ||
    data.page !== requestedPage || data.limit !== requestedLimit) return null
  const total = Number(data.total)
  if (data.data.length > Math.max(0, total - (requestedPage - 1) * requestedLimit)) return null
  const totalPages = Math.max(1, Math.ceil(total / requestedLimit))
  const pagination = obj(data.pagination)
  if (pagination && ((pagination.totalPages !== undefined && pagination.totalPages !== totalPages) ||
    (pagination.total !== undefined && pagination.total !== total) ||
    (pagination.page !== undefined && pagination.page !== requestedPage) ||
    (pagination.limit !== undefined && pagination.limit !== requestedLimit))) return null
  return { page: requestedPage, total, totalPages, canPrev: requestedPage > 1, canNext: requestedPage < totalPages }
}
export function productReceipt(value: unknown, expected: Dict, editId: string) {
  const result = obj(value), row = obj(result?.data), id = rowId(row)
  if (!result || result.success === false || !row || !id || (editId && id !== editId)) return false
  return ["name","sku","description","category_id","store_id","seller_id","status","image_url"].every(key => row[key] === expected[key]) &&
    ["price","sale_price","stock_available"].every(key => sameNumber(row[key], expected[key]))
}
export function orderReceipt(value: unknown, id: string, state: string, cashPayment = false) {
  const result = obj(value), row = obj(result?.data)
  if (!result || result.success === false || !row || rowId(row) !== id) return false
  return cashPayment
    ? result.success === true && row.payment_status === state && row.payment_method === "cash_on_delivery"
    : row.status === state
}
export function storeReceipt(value: unknown, id: string, expected: Dict) {
  const result = obj(value), row = obj(result?.data), design = obj(row?.design), wanted = obj(expected.design)
  if (!result || result.success !== true || !row || rowId(row) !== id || !design || !wanted) return false
  const status = expected.status === "approved" ? "active" : expected.status
  return row.status === status && row.name === expected.name && row.slug === expected.slug &&
    sameNumber(row.commission_rate, expected.commissionRate) && row.logo === expected.logo && row.coverImage === expected.coverImage &&
    Object.keys(wanted).every(key => design[key] === wanted[key])
}
export function archiveReceipt(value: unknown) {
  return obj(value)?.success === true
}
export function adminTaskStatus({ connected, checking, globalError, localError, ready, localChecking = false }: {
  connected: boolean; checking: boolean; globalError: boolean; localError: boolean; ready: boolean; localChecking?: boolean
}) {
  if (!connected) return { tone: "idle", text: "Hesabı bağla" }
  if (globalError) return { tone: "error", text: "Ana bağlantı doğrulanamadı" }
  if (localError) return { tone: "warning", text: ready ? "Genel bağlantı var; bu bölümün verisi alınamadı" : "Bu bölümün verisi alınamadı" }
  if (checking || localChecking) return { tone: "pending", text: localChecking ? "Bölüm verisi kontrol ediliyor" : "Ana bağlantı kontrol ediliyor" }
  return ready ? { tone: "ready", text: "Ana bağlantı doğrulandı" } : { tone: "idle", text: "Ana bağlantı henüz doğrulanmadı" }
}
