import { test } from 'node:test'
import assert from 'node:assert/strict'
import { releaseStatus } from '../functions/api/release-status.ts'
const endpoint='https://popitry-mercur-admin.pages.dev/api/release-status'
const request=(url=endpoint,method='GET')=>new Request(url,{method,headers:{authorization:'Bearer fixture'}})
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status})
const head='a'.repeat(40)
test('rejects input parameters, writes and anonymous calls before network',async()=>{
 const no=async()=>{throw Error('no network')}
 for(const [req,status] of [[request(endpoint+'?url=https://evil.example'),400],[request(endpoint,'POST'),405],[new Request(endpoint),401]] as const) assert.equal((await releaseStatus(req,no as typeof fetch)).status,status)
})
test('invalid admin cannot access providers',async()=>{
 let count=0;const f=async()=>{count++;return json({},403)}
 assert.equal((await releaseStatus(request(),f as typeof fetch)).status,403);assert.equal(count,1)
})
test('non-user response fails closed',async()=>{
 let count=0;const f=async()=>{count++;return json({customer:{id:'customer'}})}
 assert.equal((await releaseStatus(request(),f as typeof fetch)).status,403);assert.equal(count,1)
})
test('provider and health results are distinct; no credentials leak; only exact head',async()=>{
 const f=async(url: string,init: RequestInit)=>{
  if(url.endsWith('/admin/users/me')){assert.equal(new Headers(init.headers).get('authorization'),'Bearer fixture');return json({user:{id:'admin'}})}
  assert.equal(new Headers(init.headers).get('authorization'),null);assert.equal(new Headers(init.headers).get('cookie'),null);assert.equal(init.redirect,'manual')
  if(url.includes('popitry-ecommerce'))return json({},404)
  if(url.endsWith('/main')||url.endsWith('/master'))return json({commit:{sha:head}})
  if(url.includes('/pulls?'))return json([{number:42,head:{sha:head},body:'untrusted'}])
  if(url.includes('/actions/runs?'))return json({workflow_runs:[{id:1,status:'completed',head_sha:head,conclusion:'success'},{id:2,status:'completed',head_sha:'b'.repeat(40),conclusion:'success'}]})
  return json({},200)
 }
 const r=await releaseStatus(request(),f as typeof fetch);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store')
 const data=await r.json();assert.equal(data.actionsEnabled,false);assert.equal(data.providerDeployment,'unverified');assert.equal(data.repos[1].visibility,'unavailable');assert.equal(data.repos[0].runs.length,1);assert.equal(data.repos[0].openPulls[0].number,42);assert.equal(data.hosts[0].deployment,'unverified');assert.equal(JSON.stringify(data).includes('untrusted'),false)
})
