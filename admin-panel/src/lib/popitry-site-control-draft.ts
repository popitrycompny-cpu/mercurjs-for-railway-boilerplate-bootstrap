// Site controls have a distinct draft from widget order/theme/logistics/COD.
// Adminium v82 accepts sparse fields, but backend has no atomic version/CAS.
// The UI preflight catches observed stale values, not concurrent DB writes.
type RecordValue = Record<string, unknown>
function record(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {}
}
const text = (value: unknown, fallback = "") => typeof value === "string" && value ? value : fallback
const topKeys = ["siteName","logoUrl","faviconUrl","appIconUrl","siteDescription","announcementText","maintenanceMode","maintenanceTitle","maintenanceMessage","appKillSwitch"]
const headerKeys = ["brandName","searchPlaceholder","showFavorites","showNotifications","showCart","webLogoUrl","webFaviconUrl","webAnnouncementText"]
const splashKeys = ["enabled","showOnWeb","title","badge","subtitle","image","backgroundColor","gradientColor","accentColor","durationSeconds"]
function fingerprint(object: RecordValue, keys: string[]) {
  return keys.map(key => [key, Object.prototype.hasOwnProperty.call(object,key), object[key]])
}
export function readSiteControlSnapshot(input: unknown) {
  const root = record(input), header = record(root.homeHeader), splash = record(root.splashScreen)
  const siteName = text(root.siteName,"Popitry")
  const duration = Number(splash.durationSeconds || 3)
  const values = {
    siteName, logoUrl:text(root.logoUrl), faviconUrl:text(root.faviconUrl), appIconUrl:text(root.appIconUrl),
    siteDescription:text(root.siteDescription), announcementText:text(root.announcementText),
    maintenanceMode:root.maintenanceMode===true, maintenanceTitle:text(root.maintenanceTitle,"Sistem Bakımda"),
    maintenanceMessage:text(root.maintenanceMessage), appKillSwitch:root.appKillSwitch===true,
    homeHeader:{
      brandName:text(header.brandName,siteName), searchPlaceholder:text(header.searchPlaceholder,"Ürün, kategori veya marka ara"),
      showFavorites:header.showFavorites!==false, showNotifications:header.showNotifications!==false, showCart:header.showCart!==false,
    },
    splashScreen:{
      enabled:splash.enabled===true, showOnWeb:typeof splash.showOnWeb==="boolean"?splash.showOnWeb:undefined,
      title:text(splash.title), badge:text(splash.badge), subtitle:text(splash.subtitle), image:text(splash.image),
      backgroundColor:text(splash.backgroundColor,"#0A0A14"),gradientColor:text(splash.gradientColor,"#1E1B4B"),
      accentColor:text(splash.accentColor,"#A855F7"),durationSeconds:Number.isFinite(duration)?Math.max(1,Math.min(15,duration)):3,
    },
  }
  return {values,fingerprint:JSON.stringify([fingerprint(root,topKeys),fingerprint(header,headerKeys),fingerprint(splash,splashKeys)])}
}
type Snapshot = ReturnType<typeof readSiteControlSnapshot>
export type SiteControlValues = Snapshot["values"]
export type SiteControlSnapshot = Snapshot
const equalKeys = (a:RecordValue,b:RecordValue,keys:string[]) => keys.every(k=>a[k]===b[k])
const same = (a:SiteControlValues,b:SiteControlValues) =>
  equalKeys(a,b,topKeys) && equalKeys(a.homeHeader,b.homeHeader,headerKeys) && equalKeys(a.splashScreen,b.splashScreen,splashKeys)
export function siteControlDirty(base:Snapshot|null,draft:SiteControlValues) {
  return base!==null && !same(base.values,draft)
}
export function siteControlReconcile(base:Snapshot|null,draft:SiteControlValues,incoming:Snapshot):"adopt"|"preserve"|"conflict" {
  if(!base||!siteControlDirty(base,draft)||same(draft,incoming.values)) return "adopt"
  return base.fingerprint===incoming.fingerprint?"preserve":"conflict"
}
function changed(base:RecordValue,draft:RecordValue,keys:string[]) {
  return Object.fromEntries(keys.filter(key=>draft[key]!==undefined && draft[key]!==base[key]).map(key=>[key,draft[key]]))
}
export function planSiteControlSave(base:Snapshot,draft:SiteControlValues,latest:Snapshot):{kind:"none"|"conflict"}|{kind:"save",payload:RecordValue} {
  if(!siteControlDirty(base,draft)) return {kind:"none"}
  // Conservative conflict for any changed field in this controlled group,
  // including hidden web aliases; unrelated widget/layout/slides stay outside.
  if(latest.fingerprint!==base.fingerprint) return {kind:"conflict"}
  const payload = changed(base.values,draft,topKeys)
  const header = changed(base.values.homeHeader,draft.homeHeader,headerKeys)
  const splash = changed(base.values.splashScreen,draft.splashScreen,splashKeys)
  if("logoUrl" in payload) header.webLogoUrl=draft.logoUrl
  if("faviconUrl" in payload) header.webFaviconUrl=draft.faviconUrl
  if("announcementText" in payload) header.webAnnouncementText=draft.announcementText
  // These dependent booleans jointly define public maintenanceMode; preserve
  // verification semantics by saving the pair from the same checked snapshot.
  if("maintenanceMode" in payload || "appKillSwitch" in payload){
    payload.maintenanceMode=draft.maintenanceMode
    payload.appKillSwitch=draft.appKillSwitch
  }
  if(Object.keys(header).length)payload.homeHeader=header
  if(Object.keys(splash).length)payload.splashScreen=splash
  return Object.keys(payload).length?{kind:"save",payload}:{kind:"none"}
}
