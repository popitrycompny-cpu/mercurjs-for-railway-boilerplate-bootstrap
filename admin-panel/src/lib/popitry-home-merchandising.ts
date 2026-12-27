import { normalizeHeroProductId } from "./popitry-hero-products.ts"

export const MAX_FEATURED_PRODUCTS = 8
export const MAX_HOME_CATEGORIES = 6
export type MerchandiseOption = { id: string; name: string }

export function normalizeMerchandiseIds(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(normalizeHeroProductId).filter(Boolean))].slice(0, max)
}

export function appendMerchandiseId(current: string[], id: string, options: readonly { id: string }[], max: number): string[] {
  if (!options.some(option => option.id === id)) return current
  return normalizeMerchandiseIds([...current, id], max)
}

export async function readPublicHomeCategories(
  url: string,
  request: typeof fetch = fetch,
): Promise<MerchandiseOption[]> {
  const response = await request(url, { method: "GET", headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) })
  const payload = await response.json()
  if (!response.ok || payload?.success !== true || !Array.isArray(payload?.data)) throw new Error("Yayındaki kategoriler alınamadı.")
  const options: MerchandiseOption[] = []
  for (const row of payload.data) {
    const id = normalizeHeroProductId(row?.id)
    if (!id || typeof row?.name !== "string" || !row.name || row.isActive !== true || row.level !== 0 || row.parentId || row.parent || options.some(option => option.id === id)) continue
    options.push({ id, name: row.name })
  }
  return options
}
