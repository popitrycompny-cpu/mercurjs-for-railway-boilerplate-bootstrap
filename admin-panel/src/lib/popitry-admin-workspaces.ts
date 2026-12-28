export const POPITRY_WORKSPACES = [
  { id: "overview", label: "Genel bakış", hash: "#overview", description: "Canlı satış, stok ve bağlantı özeti" },
  { id: "site", label: "Siteyi düzenle", hash: "#site-settings", description: "Widget, içerik, görünüm ve yayın" },
  { id: "catalog", label: "Satıcılar ve ürünler", hash: "#sellers", description: "Mağaza, hesap, ürün ve kategori" },
  { id: "orders", label: "Sipariş ve finans", hash: "#orders", description: "Sipariş, iade, tahsilat ve kayıtlar" },
  { id: "system", label: "Sistem ve güvenlik", hash: "#system", description: "Ekip, otomasyon, AI ve bağlantılar" },
  { id: "develop", label: "Geliştir ve yayınla", hash: "#develop", description: "Kod, test ve dağıtım durumları" },
] as const

export type PopitryWorkspace = typeof POPITRY_WORKSPACES[number]["id"]
const anchors: Record<string, PopitryWorkspace> = {
  overview: "overview", "site-settings": "site", "web-widget-editor": "site", theme: "site", marketing: "catalog",
  products: "catalog", sellers: "catalog", stores: "catalog", orders: "orders", aftercare: "orders", finance: "orders",
  system: "system", security: "system", ai: "system", automations: "system", apps: "system", develop: "develop",
  banners: "site", reviews: "catalog", notifications: "system",
}
export function popitryWorkspaceForHash(hash: string): PopitryWorkspace {
  return Object.prototype.hasOwnProperty.call(anchors, hash.replace(/^#/, "")) ? anchors[hash.replace(/^#/, "")] : "overview"
}
