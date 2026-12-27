export type HeroProduct = { id: string; name: string; price: number }

export function normalizeHeroProductId(value: unknown): string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value) ? value : ""
}

export async function readPublicHeroCatalog(
  url: string,
  page: number,
  request: typeof fetch = fetch,
): Promise<{products: HeroProduct[]; hasNext: boolean}> {
  if (!Number.isInteger(page) || page < 1) throw new Error("Geçersiz katalog sayfası.")
  const target = url + "?limit=100&page=" + page
  const response = await request(target, { method: "GET", headers: {accept: "application/json"}, cache: "no-store", signal: AbortSignal.timeout(15_000) })
  const payload = await response.json()
  if (!response.ok || payload?.success !== true || !Array.isArray(payload?.data)) throw new Error("Yayındaki ürün kataloğu alınamadı.")
  const products: HeroProduct[] = []
  for (const row of payload.data) {
    const id = normalizeHeroProductId(row?.id)
    const name = typeof row?.name === "string" ? row.name : ""
    const price = Number(row?.salePrice ?? row?.price)
    if (!id || !name || !Number.isFinite(price) || price < 0 || !["active","published"].includes(row?.status) || !(Number(row?.stock?.available) > 0) || products.some(p => p.id === id)) continue
    products.push({id,name,price})
  }
  return {products, hasNext: payload.data.length === 100}
}
