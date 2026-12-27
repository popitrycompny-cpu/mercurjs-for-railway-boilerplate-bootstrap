import { normalizeHeroProductId } from "./popitry-hero-products.ts"
import { normalizeMerchandiseIds, MAX_FEATURED_PRODUCTS, MAX_HOME_CATEGORIES } from "./popitry-home-merchandising.ts"

export type WebWidgetLayout = {
  order: string[]
  showHero: boolean
  useCmsHeroImageLink?: boolean
  showFeaturedProducts: boolean
  showCategories: boolean
  showRecentProducts: boolean
  heroProductId?: string
  heroSideProductId?: string
  featuredProductIds?: string[]
  homeCategoryIds?: string[]
}

export function readWidgetLayout(value: unknown, defaults: readonly string[], fallback: readonly string[] = defaults): WebWidgetLayout {
  const header = value && typeof value === "object" ? value as Record<string, unknown> : {}
  const order = Array.isArray(header.webWidgetOrder)
    ? [...new Set(header.webWidgetOrder.filter((key): key is string => typeof key === "string" && defaults.includes(key)))]
    : [...fallback]
  return { order, showHero: header.showHero !== false, useCmsHeroImageLink: header.useCmsHeroImageLink === true, showFeaturedProducts: header.showFeaturedProducts !== false, showCategories: header.showCategories !== false, showRecentProducts: header.showRecentProducts !== false, heroProductId: normalizeHeroProductId(header.heroProductId), heroSideProductId: normalizeHeroProductId(header.heroSideProductId), featuredProductIds: normalizeMerchandiseIds(header.featuredProductIds, MAX_FEATURED_PRODUCTS), homeCategoryIds: normalizeMerchandiseIds(header.homeCategoryIds, MAX_HOME_CATEGORIES) }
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
  return { homeHeader: { webWidgetOrder: layout.order, showHero: layout.showHero, useCmsHeroImageLink: layout.useCmsHeroImageLink === true, showFeaturedProducts: layout.showFeaturedProducts, showCategories: layout.showCategories, showRecentProducts: layout.showRecentProducts, heroProductId: normalizeHeroProductId(layout.heroProductId), heroSideProductId: normalizeHeroProductId(layout.heroSideProductId), featuredProductIds: normalizeMerchandiseIds(layout.featuredProductIds, MAX_FEATURED_PRODUCTS), homeCategoryIds: normalizeMerchandiseIds(layout.homeCategoryIds, MAX_HOME_CATEGORIES) } }
}
