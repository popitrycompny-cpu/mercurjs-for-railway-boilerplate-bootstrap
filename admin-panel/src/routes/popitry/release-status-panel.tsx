import { Badge, Button, Text } from '@medusajs/ui'
import { useState } from 'react'
import { backendUrl, sdk } from '../../lib/client'

type Snapshot = {
  checkedAt: string
  mode: 'read-only'
  providerDeployment: 'unverified'
  actionsEnabled: false
  repos: Array<{id:string,name:string,repo:string,branch:string,visibility:string,sha:string|null,prCount:number|null,openPulls?:Array<{number:number,sha:string|null}>,runs:Array<{id:number,status:string|null,conclusion:string|null}>,reason:string|null}>
  hosts: Array<{id:string,name:string,url:string,httpStatus:number|null,reachable:boolean|null,deployment:'unverified'}>
}
export function ReleaseStatusPanel() {
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
  const [pending,setPending]=useState(false)
  const [failed,setFailed]=useState(false)
  const refresh=async()=>{
    setPending(true);setFailed(false);setSnapshot(null)
    try {
      const base = new URL(backendUrl, window.location.href)
      if (base.origin !== window.location.origin || base.pathname.replace(/\/+$/, '') !== '/api') throw new Error('Same-origin Pages release adapter is unavailable')
      const data=await sdk.client.fetch<Snapshot>('/release-status',{method:'GET'})
      if(data?.mode!=='read-only'||data.actionsEnabled!==false||!Array.isArray(data.repos)||!Array.isArray(data.hosts)) throw new Error('Invalid release status')
      setSnapshot(data)
    }catch{setFailed(true)}finally{setPending(false)}
  }
  return <div className="flex min-w-0 flex-col gap-y-3 rounded-lg border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Badge color="grey">Salt okunur · Yayın komutu bağlı değil</Badge>
      <Button size="small" variant="secondary" isLoading={pending} onClick={refresh}>Sürüm durumunu kontrol et</Button>
    </div>
    <Text size="small" className="text-ui-fg-subtle">GitHub ana dalı, görünen açık PR'lar ve aynı commit için CI kayıtları; canlı adreslerde yalnızca HTTP erişimi kontrol edilir. HTTP 200, doğru dağıtım sürümünü kanıtlamaz.</Text>
    {failed&&<Text size="small" role="alert">Durum okunamadı. Yönetim oturumunu ve bağlantıyı kontrol et.</Text>}
    {snapshot&&<>
      <Text size="small">Son kontrol: {new Date(snapshot.checkedAt).toLocaleString('tr-TR')}</Text>
      {snapshot.repos.map(repo=><div key={repo.id} className="min-w-0 rounded-lg border p-2">
        <Text weight="plus">{repo.name}</Text>
        <Text size="small">{repo.branch}: {repo.sha?.slice(0,12)||'Doğrulanamadı'}</Text>
        <Text size="small">Açık PR (ilk 30): {repo.prCount??'Bilinmiyor'} · CI: {repo.runs.length?repo.runs.map(x=>x.conclusion||x.status||'bilinmiyor').join(', '):'Kayıt doğrulanamadı'}</Text>
        {repo.openPulls?.map(pr=><a key={pr.number} className="mr-2 text-ui-fg-interactive" href={`https://github.com/${repo.repo}/pull/${pr.number}`} target="_blank" rel="noreferrer">#{pr.number}</a>)}
        {repo.reason&&<Text size="small">{repo.reason}</Text>}
      </div>)}
      {snapshot.hosts.map(host=><div key={host.id} className="flex flex-wrap items-center justify-between gap-1 rounded-lg border p-2"><Text size="small">{host.name}</Text><Badge color={host.reachable?'green':'grey'}>{host.httpStatus===null?'Erişim doğrulanamadı':`HTTP ${host.httpStatus}`} · dağıtım SHA bilinmiyor</Badge></div>)}
    </>}
    <Text size="small" className="text-ui-fg-subtle">Yayınlama ve geri alma için sağlayıcı izinleri, kesin commit doğrulaması ve denetimli onay henüz etkinleştirilmedi.</Text>
  </div>
}
