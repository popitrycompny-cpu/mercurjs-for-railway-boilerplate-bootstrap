// Server-only adapter for an existing Worker service binding. No public CORS,
// unrestricted proxy or network fallback; Adminium auth is checked in Worker.
type AiService = { fetch(request: Request): Promise<Response> }
type Env = { POPITRY_ADMIN_AI_WORKER?: AiService }
const ORIGIN = "https://popitry-mercur-admin.pages.dev"
const WORKER = "https://popitry-plus.popitrycompny.workers.dev"
const ERROR_COPY: Record<string, [number, string]> = {
  AI_ADMIN_AUTH: [401, "Geçerli Popitry yönetici oturumu gerekli."],
  AI_ADMIN_ROLE: [403, "Bu yapay zekâ asistanı yalnızca yöneticiye açıktır."],
  AI_ADMIN_CONFIG: [503, "Yönetici AI bağlantısı veya ücretsiz hesap doğrulaması eksik."],
  AI_ADMIN_SENSITIVE: [400, "Kişisel bilgi, parola, anahtar veya özel kaydı çıkarıp tekrar sor."],
  AI_INPUT: [400, "Mesaj biçimi geçersiz."],
  AI_INPUT_LIMIT: [413, "Mesaj çok uzun."],
  AI_RATE_LIMIT: [429, "AI kullanım sınırına ulaşıldı."],
  AI_RATE_UNAVAILABLE: [503, "AI kullanım sınırı şu anda doğrulanamıyor."],
  AI_MODEL_QUOTA: [429, "Günlük ücretsiz AI kotası doldu."],
  AI_MODEL_ACCESS: [503, "AI modeli hesap için şu anda erişilebilir değil."],
  AI_MODEL_CAPACITY: [503, "AI sağlayıcısı şu anda yoğun."],
  AI_MODEL_TIMEOUT: [503, "AI sağlayıcısı zamanında yanıt vermedi."],
  AI_MODEL_ERROR: [503, "AI sağlayıcısı şu anda yanıt veremiyor."],
  AI_MODEL_RESPONSE: [503, "AI sağlayıcısından anlaşılır bir yanıt alınamadı."],
  AI_PROFILE: [503, "Yönetici oturumu şu anda doğrulanamıyor."],
  AI_ADMIN_PROFILE_TIMEOUT: [503, "Yönetici oturumu zamanında doğrulanamadı."],
  AI_ADMIN_PROFILE_NETWORK: [503, "Yönetici oturumu sunucusuna ulaşılamadı."],
  AI_ADMIN_PROFILE_HTTP: [503, "Yönetici oturumu sunucusu şu anda yanıt veremiyor."],
  AI_ADMIN_PROFILE_REDIRECT: [503, "Yönetici oturumu bağlantısı doğrulanamadı."],
  AI_ADMIN_PROFILE_CONTRACT: [503, "Yönetici oturumu yanıtı doğrulanamadı."],
  AI_TRANSPORT: [503, "AI bağlantısı şu anda tamamlanamadı."],
}
function json(data: unknown, status = 200): Response {
  return Response.json(data, {status, headers: {"cache-control":"no-store","x-content-type-options":"nosniff"}})
}
function fail(code: string, status?: number, message?: string): Response {
  const [knownStatus, knownMessage] = Object.hasOwn(ERROR_COPY, code) ? ERROR_COPY[code] : ERROR_COPY.AI_TRANSPORT
  return json({success:false,code,message:message ?? knownMessage}, status ?? knownStatus)
}
async function body(request: Request): Promise<string> {
  const reader=request.body?.getReader()
  if(!reader) throw Error("AI_INPUT")
  const chunks: Uint8Array[]=[]
  let n=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    n+=value.byteLength
    if(n>8000){await reader.cancel();throw Error("AI_INPUT_LIMIT")}
    chunks.push(value)
  }
  const bytes=new Uint8Array(n)
  let offset=0
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const value=new TextDecoder("utf-8",{fatal:true}).decode(bytes)
  JSON.parse(value)
  return value
}
export async function onRequest({request,env}: {request: Request; env: Env}): Promise<Response> {
  const url=new URL(request.url)
  if(url.origin!==ORIGIN)return fail("AI_ADMIN_CONFIG")
  const status=url.pathname==="/api/admin-ai/status"
  if(!status&&url.pathname!=="/api/admin-ai/chat")return fail("AI_PATH",404,"Bulunamadı.")
  if(url.search)return fail("AI_INPUT")
  if(request.method!==(status?"GET":"POST"))return fail("AI_METHOD",405,"İstek yöntemi geçersiz.")
  const from=request.headers.get("origin")
  const fetchSite=request.headers.get("sec-fetch-site")
  if((from!==null&&from!==ORIGIN)||(!status&&from!==ORIGIN)||(fetchSite!==null&&fetchSite!=="same-origin"))return fail("AI_ORIGIN",403,"İstek kaynağı geçersiz.")
  const auth=request.headers.get("authorization")||""
  if(!/^Bearer [^\s]{16,2048}$/.test(auth))return fail("AI_ADMIN_AUTH")
  if(!env.POPITRY_ADMIN_AI_WORKER||typeof env.POPITRY_ADMIN_AI_WORKER.fetch!=="function")return fail("AI_ADMIN_CONFIG")
  let data: string | undefined
  if(!status){
    if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail("AI_CONTENT_TYPE",415,"JSON isteği gerekli.")
    try { data=await body(request) } catch(e){return fail(e instanceof Error&&e.message==="AI_INPUT_LIMIT"?"AI_INPUT_LIMIT":"AI_INPUT")}
  }
  // Browser authorization is forwarded only over the explicit service binding;
  // it is never sent to a public direct/cross-origin fetch or to the model.
  const headers: Record<string,string>={Authorization:auth,Origin:ORIGIN,Accept:"application/json"}
  if(data!==undefined)headers["Content-Type"]="application/json"
  try{
    const response=await env.POPITRY_ADMIN_AI_WORKER.fetch(new Request(WORKER+url.pathname,{method:request.method,headers,redirect:"manual",...(data!==undefined?{body:data}:{})}))
    if(response.status===0||response.type==='opaqueredirect'||response.status>=300&&response.status<400)return fail('AI_TRANSPORT')
    let payload: unknown
    try { payload=await response.json() } catch { return fail("AI_TRANSPORT") }
    if(!payload||typeof payload!=="object"||Array.isArray(payload))return fail("AI_TRANSPORT")
    const out=payload as Record<string,unknown>
    if(!response.ok){
      const code=typeof out.code==="string"&&Object.hasOwn(ERROR_COPY,out.code)?out.code:"AI_TRANSPORT"
      return fail(out.success===false&&ERROR_COPY[code]?.[0]===response.status?code:'AI_TRANSPORT')
    }
    if(out.success!==true||out.source!=="workers-ai"||out.advisoryOnly!==true)return fail("AI_TRANSPORT")
    if(status){
      if(out.status!=="configured"||out.inferenceVerified!==false||out.requiresAuthentication!==true)return fail("AI_TRANSPORT")
      return json({success:true,source:"workers-ai",status:"configured",inferenceVerified:false,advisoryOnly:true,requiresAuthentication:true})
    }
    if(typeof out.content!=="string"||!out.content.trim()||out.content.length>4000)return fail("AI_MODEL_RESPONSE")
    return json({success:true,source:"workers-ai",advisoryOnly:true,content:out.content.trim()})
  }catch{return fail("AI_TRANSPORT")}
}
