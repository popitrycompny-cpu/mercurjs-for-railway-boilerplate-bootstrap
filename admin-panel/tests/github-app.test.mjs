import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, verify } from 'node:crypto'
import {releaseStatus} from '../functions/api/release-status.ts'
const endpoint='https://popitry-mercur-admin.pages.dev/api/release-status'
const request=(url=endpoint,method='GET',headers={authorization:'Bearer fixture-admin'})=>new Request(url,{method,headers})
const key=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{format:'pem',type:'pkcs1'},publicKeyEncoding:{format:'pem',type:'spki'}})
const env={POPITRY_GITHUB_APP_ID:'123456',POPITRY_GITHUB_INSTALLATION_ID:'789012',POPITRY_GITHUB_PRIVATE_KEY:key.privateKey}
const repos=[{id:1505767946,full_name:'popitrycompny-cpu/popitry-plus'},{id:1433623152,full_name:'popitrycompny-cpu/popitry-ecommerce'},{id:1495244530,full_name:'popitrycompny-cpu/mercurjs-for-railway-boilerplate-bootstrap'}]
const permissions={metadata:'read',contents:'read',pull_requests:'read',actions:'read',checks:'read'}
const token='fixture-read-token-abcdefghijklmnopqrstuvwxyz'
const record={token,repositories:repos,permissions,expires_at:new Date(Date.now()+3600000).toISOString()}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status})
function provider(result=record) {
 const calls=[]
 const fetcher=async(url,init)=>{
  calls.push({url,method:init.method})
  const h=new Headers(init.headers)
  assert.equal(init.redirect,'manual')
  if(url.endsWith('/admin/users/me')){assert.equal(h.get('authorization'),'Bearer fixture-admin');return json({user:{id:'admin'}})}
  assert.equal(h.get('cookie'),null)
  if(url==='https://api.github.com/app/installations/789012/access_tokens'){
   assert.equal(init.method,'POST')
   const [header,payload,sig]=h.get('authorization').slice(7).split('.')
   assert.deepEqual(JSON.parse(Buffer.from(header,'base64url')),{alg:'RS256',typ:'JWT'})
   const claims=JSON.parse(Buffer.from(payload,'base64url'));assert.equal(claims.iss,'123456');assert.ok(claims.iat<Date.now()/1000);assert.ok(claims.exp>Date.now()/1000)
   assert.ok(verify('sha256',Buffer.from(header+'.'+payload),key.publicKey,Buffer.from(sig,'base64url')))
   assert.deepEqual(JSON.parse(init.body),{repository_ids:repos.map(r=>r.id),permissions})
   return result instanceof Response?result:json(result,201)
  }
  assert.equal(init.method,'GET')
  if(url.startsWith('https://api.github.com/repos/')){
   assert.equal(h.get('authorization'),'Bearer '+token)
   assert.ok(repos.some(r=>url.startsWith('https://api.github.com/repos/'+r.full_name+'/')))
   if(url.includes('/branches/'))return json({commit:{sha:'a'.repeat(40)}})
   if(url.includes('/pulls?'))return json([])
   if(url.includes('/actions/runs?'))return json({workflow_runs:[]})
   assert.fail('Unexpected provider read')
  }
  assert.equal(h.get('authorization'),null)
  return json({})
 }
 return {calls,fetcher}
}
test('real WebCrypto PKCS1 JWT signature, exact scoped token and no credential leakage',async()=>{
 const p=provider(),data=await(await releaseStatus(request(),p.fetcher,env)).json()
 assert.equal(data.githubConnection,'github-app');assert.equal(data.actionsEnabled,false);assert.ok(data.repos.every(r=>r.visibility==='authorized'&&r.sha==='a'.repeat(40)))
 assert.equal(p.calls.filter(x=>x.method==='POST').length,1)
 assert.equal(p.calls.filter(x=>x.url.startsWith('https://api.github.com/repos/')).length,9)
 const body=JSON.stringify(data);assert.equal(body.includes(token),false);assert.equal(body.includes('fixture-admin'),false);assert.equal(body.includes('PRIVATE KEY'),false)
})
test('missing binding, malformed credential or preview domain never downgrades or contacts GitHub',async()=>{
 for(const [e,url] of [[{...env,POPITRY_GITHUB_PRIVATE_KEY:undefined},endpoint],[{...env,POPITRY_GITHUB_INSTALLATION_ID:'1/../2'},endpoint],[{...env,POPITRY_GITHUB_PRIVATE_KEY:'invalid'},endpoint],[env,'https://preview.pages.dev/api/release-status']]){
  const p=provider(),data=await(await releaseStatus(request(url),p.fetcher,e)).json();assert.equal(data.githubConnection,'unavailable')
  assert.ok(data.repos.every(r=>r.sha===null));assert.equal(p.calls.filter(x=>x.url.includes('api.github.com')).length,0)
  assert.equal(data.hosts.length,4)
 }
})
test('wrong repo name, wrong repo ID, extra repo, missing or broader permission, expiry and token endpoint failure all fail closed',async()=>{
 const invalid=[{...record,repositories:[...repos,{id:4,full_name:'other/repo'}]},{...record,repositories:[{...repos[0],id:5},...repos.slice(1)]},{...record,repositories:[{...repos[0],full_name:'other/repo'},...repos.slice(1)]},{...record,permissions:{...permissions,contents:'write'}},{...record,permissions:{...permissions,issues:'read'}},{...record,permissions:{metadata:'read'}},{...record,expires_at:new Date(Date.now()+60000).toISOString()},{...record,expires_at:new Date(Date.now()+7200000).toISOString()},{...record,token:'malformed token'},json({},403),new Response(null,{status:302,headers:{location:'https://evil.example'}})]
 for(const value of invalid){
  const p=provider(value),data=await(await releaseStatus(request(),p.fetcher,env)).json()
  assert.equal(data.githubConnection,'unavailable');assert.ok(data.repos.every(r=>r.sha===null))
  assert.equal(p.calls.filter(x=>x.url.startsWith('https://api.github.com/repos/')).length,0)
 }
})
test('unauthorized requests never mint a provider token',async()=>{
 for(const req of [request(endpoint,'POST'),request(endpoint,'GET',{}),request(endpoint,'GET',{authorization:'Bearer fixture-admin',origin:'https://evil.example'})]){
  const p=provider();const r=await releaseStatus(req,p.fetcher,env);assert.ok([401,403,405].includes(r.status));assert.equal(p.calls.length,0)
 }
 let count=0;const r=await releaseStatus(request(),async()=>{count++;return json({},401)},env);assert.equal(r.status,401);assert.equal(count,1)
})
test('explicit API quota header is reported without copying provider response body',async()=>{
 const data=await(await releaseStatus(request(),async(url)=>url.endsWith('/admin/users/me')?json({user:{id:'admin'}}):new Response('private upstream details',{status:403,headers:{'x-ratelimit-remaining':'0'}}))).json()
 assert.equal(data.githubConnection,'anonymous');assert.ok(data.repos.every(r=>r.reason==='GitHub okuma kotası dolu'));assert.equal(JSON.stringify(data).includes('private upstream details'),false)
})
