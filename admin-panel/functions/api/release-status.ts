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
// All upstream calls use GET and fixed destinations, never incoming path/URL parameters.
async function bounded<T>(fetcher: typeof fetch, url: string, init: RequestInit, consume: (r: Response) => Promise<T>, timeout = 8000): Promise<T> {
  const control = new AbortController()
  const timer = setTimeout(() => control.abort(), timeout)
  try {
    const result = await fetcher(url, { ...init, method: 'GET', redirect: 'manual', signal: control.signal })
    return await consume(result)
  } finally { clearTimeout(timer) }
}
async function readJson(fetcher: typeof fetch, url: string, headers: HeadersInit, timeout?: number) {
  return bounded(fetcher, url, {headers}, async r => {
    if (!r.ok) {
      await r.body?.cancel().catch(() => undefined)
      return {ok:false,status:r.status,data:null}
    }
    try {return {ok:true,status:r.status,data:await r.json()}}
    catch {return {ok:false,status:r.status,data:null}}
  }, timeout)
}
const githubHeaders = { accept: 'application/vnd.github+json', 'user-agent': 'Popitry-Release-Status', 'x-github-api-version': '2022-11-28' }
const sha = (value: unknown): string | null => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null
const allowedStrings = (value: unknown, values: string[]) => typeof value === 'string' && values.includes(value) ? value : null
type Pull = {number:number, sha:string|null}
type Run = {id:number,status:string|null,conclusion:string|null}
async function repoStatus(fetcher: typeof fetch, target: typeof REPOS[number]) {
  const base = `https://api.github.com/repos/${target.repo}`
  const unavailable = { ...target, visibility: 'unavailable', sha: null, openPulls: null, prCount: null, runs: null, reason: 'Depo erişimi veya GitHub kota durumu doğrulanamadı', partial:true }
  try {
    const branch = await readJson(fetcher, `${base}/branches/${target.branch}`, githubHeaders)
    if (!branch.ok) return { ...unavailable, reason: branch.status === 404 ? 'Depo özel veya anonim okuma erişimi yok' : `GitHub okuması doğrulanamadı (HTTP ${branch.status})` }
    const head = sha(branch.data?.commit?.sha)
    if (!head) return unavailable
    const [prs, runs] = await Promise.allSettled([
      readJson(fetcher, `${base}/pulls?state=open&per_page=30`, githubHeaders),
      readJson(fetcher, `${base}/actions/runs?head_sha=${head}&per_page=30`, githubHeaders),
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
    return {...target, visibility:'public',sha:head,openPulls,prCount:openPulls?.length ?? null,runs:checks,reason:openPulls===null || checks===null ? 'Bazı GitHub kayıtları okunamadı' : null, partial:true}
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
export async function releaseStatus(request: Request, fetcher: typeof fetch = fetch) {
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
  const [repos,hosts] = await Promise.all([Promise.all(REPOS.map(x=>repoStatus(fetcher,x))),Promise.all(HOSTS.map(x=>hostStatus(fetcher,x)))])
  return response(200,{checkedAt:new Date().toISOString(),mode:'read-only',providerDeployment:'unverified',actionsEnabled:false,repos,hosts})
}
export const onRequest = ({request}:{request:Request}) => releaseStatus(request)
