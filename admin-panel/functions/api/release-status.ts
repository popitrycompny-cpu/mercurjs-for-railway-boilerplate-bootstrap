// Same-origin, read-only release inspector. All destinations are compile-time constants.
const REPOS = [
  { id: 'store', name: 'Müşteri mağazası', repo: 'popitrycompny-cpu/popitry-plus', branch: 'main' },
  { id: 'commerce', name: 'Commerce ve satıcı', repo: 'popitrycompny-cpu/popitry-ecommerce', branch: 'main' },
  { id: 'admin', name: 'Popitry yönetim', repo: 'popitrycompny-cpu/mercurjs-for-railway-boilerplate-bootstrap', branch: 'master' },
] as const
const HOSTS = [
  { id: 'store', name: 'Müşteri mağazası', url: 'https://popitry-plus.popitrycompny.workers.dev/' },
  { id: 'seller', name: 'Satıcı paneli', url: 'https://popitry-seller-web.pages.dev/' },
  { id: 'admin', name: 'Popitry yönetim', url: 'https://popitry-mercur-admin.pages.dev/' },
  { id: 'backend', name: 'Render yönetim API', url: 'https://popitry-mercur-api.onrender.com/health' },
] as const
const AUTH_ORIGIN = 'https://popitry-mercur-api.onrender.com'
const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
// Consume JSON inside the same finite request budget; never follow redirects.
// Public reads use GET. The sole POST is a fixed GitHub installation-token exchange.
// All destinations are fixed; never follow redirects or caller-supplied URLs.
async function bounded<T>(fetcher: typeof fetch, url: string, init: RequestInit, consume: (r: Response) => Promise<T>, timeout = 8000): Promise<T> {
  const control = new AbortController()
  const timer = setTimeout(() => control.abort(), timeout)
  try {
    const result = await fetcher(url, { ...init, method: init.method ?? 'GET', redirect: 'manual', signal: control.signal })
    return await consume(result)
  } finally { clearTimeout(timer) }
}
async function readJson(fetcher: typeof fetch, url: string, headers: HeadersInit, timeout?: number) {
  return bounded(fetcher, url, {headers}, async r => {
    if (!r.ok) {
      await r.body?.cancel().catch(() => undefined)
      return {ok:false,status:r.status,data:null,rateLimited:r.status===429||r.headers.get('x-ratelimit-remaining')==='0'||r.headers.has('retry-after')}
    }
    try {return {ok:true,status:r.status,data:await r.json()}}
    catch {return {ok:false,status:r.status,data:null}}
  }, timeout)
}
const githubHeaders = { accept: 'application/vnd.github+json', 'user-agent': 'Popitry-Release-Status', 'x-github-api-version': '2022-11-28' }
// Runtime bindings must be encrypted Cloudflare secrets in this exact Pages project.
type AppEnv = {POPITRY_GITHUB_APP_ID?:string,POPITRY_GITHUB_INSTALLATION_ID?:string,POPITRY_GITHUB_PRIVATE_KEY?:string}
const REPOSITORY_IDS = [1505767946,1433623152,1495244530] as const
const READ_PERMISSIONS = {metadata:'read',contents:'read',pull_requests:'read',actions:'read',checks:'read'} as const
const CANONICAL_ADMIN = 'https://popitry-mercur-admin.pages.dev'
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)))
function der(tag:number,body:Uint8Array) {
  const length=body.length
  const size=length<128?[length]:length<=255?[0x81,length]:[0x82,length>>>8,length&255]
  return Uint8Array.from([tag,...size,...body])
}
async function appJwt(appId:string,pem:string) {
  // GitHub downloads PKCS#1 RSA keys. Wrap them in PKCS#8 for standard Web Crypto.
  const match=pem.trim().match(/^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----\s+([A-Za-z0-9+/=\s]+)-----END \1-----$/)
  if(!match||pem.length>12000) throw Error('invalid-key-format')
  let bytes=Uint8Array.from(atob(match[2].replace(/\s/g,'')),c=>c.charCodeAt(0))
  if(match[1]==='RSA PRIVATE KEY') bytes=der(0x30,Uint8Array.from([0x02,0x01,0x00,0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00,...der(0x04,bytes)]))
  const key=await crypto.subtle.importKey('pkcs8',bytes.buffer as ArrayBuffer,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
  const now=Math.floor(Date.now()/1000)
  const input=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iat:now-60,exp:now+540,iss:appId})
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(input))
  return input+'.'+base64url(new Uint8Array(signature))
}
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[1-9][0-9]{0,15}$/.test(value)
type ReadConnection={headers:HeadersInit,mode:'anonymous'|'github-app'} | null
async function githubConnection(fetcher:typeof fetch,env:AppEnv,origin:string):Promise<ReadConnection> {
  const appId=env.POPITRY_GITHUB_APP_ID,installationId=env.POPITRY_GITHUB_INSTALLATION_ID,pem=env.POPITRY_GITHUB_PRIVATE_KEY
  if(appId===undefined&&installationId===undefined&&pem===undefined) return {headers:githubHeaders,mode:'anonymous'}
  // No credential use on preview or arbitrary domains, and no downgrade to anonymous when configured incorrectly.
  if(origin!==CANONICAL_ADMIN||!validId(appId)||!validId(installationId)||typeof pem!=='string') return null
  try {
    const jwt=await appJwt(appId,pem)
    const record=await bounded(fetcher,'https://api.github.com/app/installations/'+installationId+'/access_tokens',{
      method:'POST',headers:{...githubHeaders,'content-type':'application/json',authorization:'Bearer '+jwt},
      body:JSON.stringify({repository_ids:REPOSITORY_IDS,permissions:READ_PERMISSIONS})
    },async r=>{if(r.status!==201){await r.body?.cancel().catch(()=>undefined);return null}return r.json()})
    // A token must be exactly the approved three repos, no broader permission and finite expiry.
    if(!record||typeof record.token!=='string'||!/^[-A-Za-z0-9_]{20,512}$/.test(record.token)||!Array.isArray(record.repositories)||record.repositories.length!==REPOSITORY_IDS.length
      ||!REPOSITORY_IDS.every((id,index)=>record.repositories.filter((r:any)=>r?.id===id&&r.full_name===REPOS[index].repo).length===1)
      ||!record.permissions||Object.keys(record.permissions).length!==Object.keys(READ_PERMISSIONS).length
      ||!Object.entries(READ_PERMISSIONS).every(([key,value])=>record.permissions[key]===value)) return null
    const expires=Date.parse(record.expires_at)
    if(!Number.isFinite(expires)||expires<=Date.now()+120000||expires>Date.now()+3700000)return null
    return {headers:{...githubHeaders,authorization:'Bearer '+record.token},mode:'github-app'}
  } catch { return null }
}
const sha = (value: unknown): string | null => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null
const allowedStrings = (value: unknown, values: string[]) => typeof value === 'string' && values.includes(value) ? value : null
type Pull = {number:number, sha:string|null}
type Run = {id:number,status:string|null,conclusion:string|null}
async function repoStatus(fetcher: typeof fetch, target: typeof REPOS[number], connection:ReadConnection) {
  const base = `https://api.github.com/repos/${target.repo}`
  const unavailable = { ...target, visibility: 'unavailable', sha: null, openPulls: null, prCount: null, runs: null, reason: 'Depo erişimi veya GitHub kota durumu doğrulanamadı', partial:true }
  if(!connection)return {...unavailable,reason:'GitHub App bağlantısı doğrulanamadı'}
  try {
    const branch = await readJson(fetcher, `${base}/branches/${target.branch}`, connection.headers)
    if (!branch.ok) return { ...unavailable, reason: branch.rateLimited ? 'GitHub okuma kotası dolu' : branch.status === 404 ? 'Depo bulunamadı veya erişim yok' : `GitHub okuması doğrulanamadı (HTTP ${branch.status})` }
    const head = sha(branch.data?.commit?.sha)
    if (!head) return unavailable
    const [prs, runs] = await Promise.allSettled([
      readJson(fetcher, `${base}/pulls?state=open&per_page=30`, connection.headers),
      readJson(fetcher, `${base}/actions/runs?head_sha=${head}&per_page=30`, connection.headers),
    ])
    let openPulls: Pull[] | null = null
    let checks: Run[] | null = null
    if (prs.status === 'fulfilled' && prs.value.ok && Array.isArray(prs.value.data)) {
      const rows = prs.value.data.slice(0,30)
      if (rows.every(x => Number.isSafeInteger(x?.number) && x.number > 0))
        openPulls = rows.map(x => ({number:x.number,sha:sha(x.head?.sha)}))
    }
    if (runs.status === 'fulfilled' && runs.value.ok && Array.isArray(runs.value.data?.workflow_runs)) {
      const rows = runs.value.data.workflow_runs.slice(0,30)
      if (rows.every((x:any) => sha(x?.head_sha) !== null && Number.isSafeInteger(x.id) && x.id > 0))
        checks = rows.filter((x:any) => x.head_sha === head).map((x:any) => ({id:x.id,status:allowedStrings(x.status,['queued','in_progress','completed','requested','waiting','pending']),conclusion:allowedStrings(x.conclusion,['success','failure','cancelled','skipped','timed_out','action_required','neutral','stale','startup_failure'])}))
    }
    return {...target, visibility:connection.mode==='github-app'?'authorized':'public',sha:head,openPulls,prCount:openPulls?.length ?? null,runs:checks,reason:openPulls===null || checks===null ? 'Bazı GitHub kayıtları okunamadı' : null, partial:true}
  } catch { return unavailable }
}
async function hostStatus(fetcher: typeof fetch, target: typeof HOSTS[number]) {
  try {
    return await bounded(fetcher,target.url,{},async r=>{
      // A GET response status proves only HTTP reachability, not deployment identity.
      await r.body?.cancel().catch(() => undefined)
      return {...target,httpStatus:r.status,reachable:r.ok,deployment:'unverified'}
    })
  } catch { return {...target,httpStatus:null,reachable:null,deployment:'unverified'} }
}
export async function releaseStatus(request: Request, fetcher: typeof fetch = fetch,env:AppEnv={}) {
  if (request.method !== 'GET') return response(405,{error:'Salt okunur'})
  const url = new URL(request.url)
  if (url.pathname !== '/api/release-status' || url.search) return response(400,{error:'Geçersiz yol veya parametre'})
  const origin=request.headers.get('origin'), site=request.headers.get('sec-fetch-site')
  if ((origin && origin!==url.origin) || (site && !['same-origin','none'].includes(site))) return response(403,{error:'Aynı kaynak gerekli'})
  // No provider requests before the existing protected Medusa admin-user endpoint succeeds.
  // Only existing session credentials go to the fixed backend; never to GitHub/public hosts.
  const credentials = new Headers({accept:'application/json'})
  for (const name of ['cookie','authorization']) {const value=request.headers.get(name); if(value) credentials.set(name,value)}
  if (!credentials.has('cookie') && !credentials.has('authorization')) return response(401,{error:'Admin oturumu gerekli'})
  try {
    const auth = await readJson(fetcher,AUTH_ORIGIN+'/admin/users/me',credentials,105000)
    if (auth.status===401 || auth.status===403) return response(auth.status,{error:'Admin oturumu gerekli'})
    if (!auth.ok) return response(503,{error:'Yönetici oturumu doğrulanamadı'})
    if (typeof auth.data?.user?.id !== 'string' || !auth.data.user.id.trim()) return response(403,{error:'Yönetici oturumu doğrulanamadı'})
  } catch {return response(503,{error:'Yönetici oturumu doğrulanamadı'})}
  const hostResults=Promise.all(HOSTS.map(x=>hostStatus(fetcher,x)))
  const connection=await githubConnection(fetcher,env,url.origin)
  const [repos,hosts] = await Promise.all([Promise.all(REPOS.map(x=>repoStatus(fetcher,x,connection))),hostResults])
  return response(200,{checkedAt:new Date().toISOString(),mode:'read-only',githubConnection:connection?.mode??'unavailable',providerDeployment:'unverified',actionsEnabled:false,repos,hosts})
}
export const onRequest = ({request,env}:{request:Request,env:AppEnv}) => releaseStatus(request,fetch,env)
