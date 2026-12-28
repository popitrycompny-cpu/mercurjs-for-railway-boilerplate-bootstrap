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

export const POPITRY_TASKS: Record<PopitryWorkspace, ReadonlyArray<{id: string; label: string}>> = {
 overview: [],
 site: [{id:"site-settings",label:"Ana sayfa ve ayarlar"},{id:"theme",label:"Tema"},{id:"banners",label:"Bannerlar"}],
 catalog: [{id:"sellers",label:"Kullanıcı ve satıcı"},{id:"stores",label:"Mağazalar"},{id:"products",label:"Ürünler"},{id:"marketing",label:"Kategoriler"},{id:"reviews",label:"Yorum ve kupon"}],
 orders: [{id:"orders",label:"Siparişler"},{id:"aftercare",label:"İade ve uyuşmazlık"},{id:"finance",label:"Finans"}],
 system: [{id:"security",label:"Ekip ve güvenlik"},{id:"notifications",label:"Duyurular"},{id:"ai",label:"AI"},{id:"automations",label:"Otomasyon"},{id:"apps",label:"Uygulamalar"}],
 develop: [],
}
export function popitryTaskForHash(hash: string): string {
 const workspace = popitryWorkspaceForHash(hash)
 const anchor = hash.replace(/^#/, "")
 const tasks = POPITRY_TASKS[workspace]
 if (tasks.some(task => task.id === anchor)) return anchor
 return tasks[0]?.id || workspace
}
