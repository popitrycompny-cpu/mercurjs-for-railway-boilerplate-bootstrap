export type WebWidgetLayout = {
  order: string[]
  showHero: boolean
  showFeaturedProducts: boolean
  showCategories: boolean
  showRecentProducts: boolean
}

export function readWidgetLayout(value: unknown, defaults: readonly string[], fallback: readonly string[] = defaults): WebWidgetLayout {
  const header = value && typeof value === "object" ? value as Record<string, unknown> : {}
  const order = Array.isArray(header.webWidgetOrder)
    ? [...new Set(header.webWidgetOrder.filter((key): key is string => typeof key === "string" && defaults.includes(key)))]
    : [...fallback]
  return { order, showHero: header.showHero !== false, showFeaturedProducts: header.showFeaturedProducts !== false, showCategories: header.showCategories !== false, showRecentProducts: header.showRecentProducts !== false }
}

export function moveWidget(order: string[], source: string, target: string): string[] {
  const start = order.indexOf(source)
  const end = order.indexOf(target)
  if (start < 0 || end < 0 || start === end) return order
  const next = [...order]
  next.splice(start, 1)
  next.splice(end, 0, source)
  return next
}

export function layoutPayload(layout: WebWidgetLayout) {
  return { homeHeader: { webWidgetOrder: layout.order, showHero: layout.showHero, showFeaturedProducts: layout.showFeaturedProducts, showCategories: layout.showCategories, showRecentProducts: layout.showRecentProducts } }
}
