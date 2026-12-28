import { Badge, Button, Text } from '@medusajs/ui'
import { useRef, useState } from 'react'
import { backendUrl, sdk } from '../../lib/client'

const REPO_PATHS = {
  store: 'popitrycompny-cpu/popitry-plus',
  commerce: 'popitrycompny-cpu/popitry-ecommerce',
  admin: 'popitrycompny-cpu/mercurjs-for-railway-boilerplate-bootstrap',
} as const
const HOST_IDS = ['store','seller','admin','backend'] as const
type RepoId = keyof typeof REPO_PATHS
type Repo = {id:RepoId,name:string,repo:string,branch:string,visibility:string,sha:string|null,prCount:number|null,openPulls:Array<{number:number,sha:string|null}>|null,runs:Array<{id:number,status:string|null,conclusion:string|null}>|null,reason:string|null}
type Host = {id:typeof HOST_IDS[number],name:string,httpStatus:number|null,reachable:boolean|null,deployment:'unverified'}
type Snapshot = {checkedAt:string,mode:'read-only',githubConnection?:'anonymous'|'github-app'|'unavailable',providerDeployment:'unverified',actionsEnabled:false,repos:Repo[],hosts:Host[]}
const validSha = (value:unknown) => value===null || (typeof value==='string' && /^[0-9a-f]{40}$/.test(value))
function isSnapshot(data:unknown): data is Snapshot {
  if(!data || typeof data!=='object')return false
  const v=data as Snapshot
  return v.mode==='read-only' && (v.githubConnection===undefined||['anonymous','github-app','unavailable'].includes(v.githubConnection)) && v.actionsEnabled===false && v.providerDeployment==='unverified' &&
    typeof v.checkedAt==='string' && Number.isFinite(Date.parse(v.checkedAt)) &&
    Array.isArray(v.repos) && v.repos.length===3 && new Set(v.repos.map(r=>r.id)).size===3 &&
    v.repos.every(r=>Object.prototype.hasOwnProperty.call(REPO_PATHS,r.id) && r.repo===REPO_PATHS[r.id] &&
      r.branch===(r.id==='admin'?'master':'main') && typeof r.name==='string' && validSha(r.sha) && (r.reason===null||typeof r.reason==='string') &&
      (r.prCount===null || (Number.isSafeInteger(r.prCount)&&r.prCount>=0&&r.prCount<=30)) &&
      (r.openPulls===null || (Array.isArray(r.openPulls)&&r.openPulls.length<=30&&r.openPulls.every(p=>Number.isSafeInteger(p.number)&&p.number>0&&validSha(p.sha)))) &&
      (r.runs===null || (Array.isArray(r.runs)&&r.runs.length<=30&&r.runs.every(x=>Number.isSafeInteger(x.id)&&x.id>0&&(x.status===null||typeof x.status==='string')&&(x.conclusion===null||typeof x.conclusion==='string'))))) &&
    Array.isArray(v.hosts) && v.hosts.length===4 && new Set(v.hosts.map(h=>h.id)).size===4 &&
    v.hosts.every(h=>HOST_IDS.includes(h.id) && typeof h.name==='string' && h.deployment==='unverified' &&
      (h.httpStatus===null || (Number.isInteger(h.httpStatus)&&h.httpStatus>=100&&h.httpStatus<=599)) &&
      (h.reachable===null||typeof h.reachable==='boolean'))
}
function ciSummary(runs:Repo['runs']) {
  if(runs===null)return 'Okunamadı'
  if(!runs.length)return 'Bu commit için kayıt yok'
  const ok=runs.filter(x=>x.conclusion==='success').length
  return `${ok}/${runs.length} görünen koşu başarılı`
}
export function ReleaseStatusPanel() {
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [pending,setPending]=useState(false)
  const [failed,setFailed]=useState(false)
  const busy=useRef(false)
  const refresh=async()=>{
    if(busy.current)return
    busy.current=true;setPending(true);setFailed(false);setSnapshot(null)
    try {
      const base = new URL(backendUrl, window.location.href)
      if (base.origin !== window.location.origin || base.pathname.replace(/\/+$/, '') !== '/api') throw new Error('Same-origin Pages release adapter is unavailable')
      const data=await sdk.client.fetch<unknown>('/release-status',{method:'GET'})
      if(!isSnapshot(data))throw new Error('Invalid release status')
      setSnapshot(data)
    }catch{setFailed(true)}finally{busy.current=false;setPending(false)}
  }
  return <section aria-label="Salt okunur sürüm durumu" aria-busy={pending} className="flex min-w-0 flex-col gap-3 rounded-lg border bg-ui-bg-base p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><Text weight="plus">Sürüm durumu</Text><Text size="xsmall" className="text-ui-fg-subtle">Salt okunur · Yayın ve geri alma bağlı değil</Text></div>
      <Button size="small" variant="secondary" disabled={pending} isLoading={pending} onClick={refresh}>Sürüm durumunu kontrol et</Button>
    </div>
    {pending&&<Text size="small" role="status">Kontrol ediliyor. Yönetim sunucusu başlatılırken bekleyebilir.</Text>}
    {failed&&<Text size="small" role="alert" className="text-ui-fg-error">Durum okunamadı. Yönetim oturumunu ve bağlantıyı kontrol et.</Text>}
    {snapshot&&<>
      <Text size="xsmall" className="text-ui-fg-muted" role="status">Son kontrol: {new Date(snapshot.checkedAt).toLocaleString('tr-TR')} · {snapshot.githubConnection==='github-app'?'GitHub App · Salt okunur':snapshot.githubConnection==='unavailable'?'GitHub bağlantısı doğrulanamadı':'GitHub · Anonim okuma'}</Text>
      <div className="divide-y rounded-md border">
        {snapshot.repos.map(repo=><div key={repo.id} className="min-w-0 p-3">
          <Text weight="plus" size="small">{repo.name}</Text>
          <Text size="xsmall">{repo.branch}: {repo.sha?.slice(0,12)||'Doğrulanamadı'}</Text>
          <Text size="xsmall" className="text-ui-fg-subtle">Görünen PR (ilk 30): {repo.prCount??'Bilinmiyor'} · Ana dal CI: {ciSummary(repo.runs)}</Text>
          {!!repo.openPulls?.length&&<details className="mt-2"><summary className="cursor-pointer text-xs font-medium">Açık PR bağlantıları</summary><div className="flex flex-wrap gap-2 pt-1">{repo.openPulls.map(pr=><a key={pr.number} className="inline-flex min-h-9 items-center rounded px-2 text-sm text-ui-fg-interactive" href={`https://github.com/${REPO_PATHS[repo.id]}/pull/${pr.number}`} target="_blank" rel="noopener noreferrer">#{pr.number}</a>)}</div></details>}
          {repo.reason&&<Text size="xsmall" className="text-ui-fg-subtle">{repo.reason}</Text>}
        </div>)}
      </div>
      <Text weight="plus" size="small">Canlı adresler</Text>
      <div className="divide-y rounded-md border">
        {snapshot.hosts.map(host=><div key={host.id} className="flex flex-wrap items-center justify-between gap-1 p-2"><Text size="small">{host.name}</Text><Badge color={host.reachable===true?'green':host.reachable===false?'red':'grey'}>{host.httpStatus===null?'Erişim doğrulanamadı':`HTTP ${host.httpStatus}`}</Badge></div>)}
      </div>
      <Text size="xsmall" className="text-ui-fg-subtle">HTTP erişimi dağıtılmış commit'i kanıtlamaz. Dağıtım SHA'sı doğrulanmadı.</Text>
    </>}
  </section>
}
