const SCHEMA = "popitry-plus-widgets-v1"
const TYPES = new Set(["mosaic-1","store","duo-1","orders","tall-1","coupons","rail","reels","mosaic-2","cart","deals","duo-2","tall-2"])
type Block = { type: string; enabled: boolean }
export type PlusLayoutPage = { slug: "home-plus"; schema: typeof SCHEMA; revision: number; status: "EMPTY" | "DRAFT" | "PUBLISHED"; blocks: Block[] }
type AdminRequest = (path: string, method: "GET" | "POST", body?: unknown) => Promise<unknown>
type Reader = () => Promise<unknown>

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
function blocks(value: unknown): Block[] {
  if (!Array.isArray(value) || value.length > TYPES.size) throw new Error("Plus widget düzeni geçersiz.")
  const parsed = value.map(raw => {
    const b = object(raw)
    if (typeof b.type !== "string" || !TYPES.has(b.type) || typeof b.enabled !== "boolean" || Object.keys(b).length !== 2)
      throw new Error("Plus widget türü veya ayarı geçersiz.")
    return {type:b.type,enabled:b.enabled}
  })
  if (new Set(parsed.map(b=>b.type)).size !== parsed.length) throw new Error("Aynı widget iki kez eklenemez.")
  return parsed
}
function page(raw: unknown): PlusLayoutPage {
  const response=object(raw), value=object(response.page)
  if (response.success!==true || value.slug!=="home-plus" || value.schema!==SCHEMA ||
      typeof value.revision!=="number" || !Number.isSafeInteger(value.revision) || value.revision<0 ||
      (value.status!=="EMPTY"&&value.status!=="DRAFT"&&value.status!=="PUBLISHED"))
    throw new Error("Plus düzen revizyonu doğrulanamadı.")
  const parsed=blocks(value.blocks)
  if (value.status==="EMPTY" ? value.revision!==0 || parsed.length!==0 : value.revision<1)
    throw new Error("Plus düzen revizyonu geçersiz.")
  return {slug:"home-plus",schema:SCHEMA,status:value.status,revision:value.revision,blocks:parsed}
}
function equal(a: Block[],b: Block[]) {
  return a.length===b.length&&a.every((value,index)=>value.type===b[index].type&&value.enabled===b[index].enabled)
}
export function getPlusWidgetOrder(value: PlusLayoutPage) {
  return value.blocks.filter(b=>b.enabled).map(b=>b.type)
}
export async function loadPlusWidgetLayout(request: AdminRequest): Promise<PlusLayoutPage> {
  return page(await request("/api/pages/draft/home-plus","GET"))
}
export async function readPublishedPlusLayout(url: string, request: typeof fetch=fetch) {
  const response=await request(url,{method:"GET",headers:{accept:"application/json"},credentials:"omit",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15_000)})
  if (!response.ok) throw new Error("Plus müşteri düzen API'si alınamadı.")
  return response.json()
}
export async function publishPlusWidgetOrder({request,readPublished,isCurrent,current,order}: {
  request: AdminRequest; readPublished: Reader; isCurrent: ()=>boolean; current: PlusLayoutPage; order: string[]
}): Promise<PlusLayoutPage> {
  const ensureCurrent=()=>{if(!isCurrent())throw new Error("Yönetici oturumu değişti. Düzeni yeniden yükleyin.")}
  ensureCurrent()
  const desired=blocks(order.map(type=>({type,enabled:true})))
  let draft=current
  if(current.status==="EMPTY"||!equal(current.blocks,desired)){
    // An ambiguous save is never automatically retried. Reload the persisted revision.
    draft=page(await request("/api/pages/draft/home-plus","POST",{schema:SCHEMA,expectedRevision:current.revision,blocks:desired}))
    ensureCurrent()
    if(draft.status!=="DRAFT"||draft.revision!==current.revision+1||!equal(draft.blocks,desired))throw new Error("Kaydedilen taslak doğrulanamadı. Sunucudan yenileyin.")
  }
  if(draft.status==="DRAFT"){
    ensureCurrent()
    const published=object(await request("/api/pages/publish/home-plus","POST",{expectedRevision:draft.revision}))
    ensureCurrent()
    if(published.success!==true||published.revision!==draft.revision||published.status!=="PUBLISHED")
      throw new Error("Yayın yanıtı doğrulanamadı. Sunucudan yenileyin.")
  }
  ensureCurrent()
  const response=object(await readPublished()), value=object(response.data)
  ensureCurrent()
  if(response.success!==true||value.slug!=="home-plus"||value.schema!==SCHEMA||value.published!==true||
      value.revision!==draft.revision||!equal(blocks(value.blocks),desired))
    throw new Error("Yayın müşteri API'sinde aynı revizyonla doğrulanamadı. Sunucudan yenileyin.")
  return {...draft,status:"PUBLISHED",blocks:desired}
}
