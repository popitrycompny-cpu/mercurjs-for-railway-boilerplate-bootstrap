import { test } from 'node:test'
import assert from 'node:assert/strict'
import {releaseStatus} from '../functions/api/release-status.ts'
const endpoint='https://popitry-mercur-admin.pages.dev/api/release-status'
const request=(url=endpoint,method='GET',headers={authorization:'Bearer fixture'})=>new Request(url,{method,headers})
const json=(value,status=200)=>new Response(JSON.stringify(value),{status})
const head='a'.repeat(40)
test('rejects any write, HEAD, arbitrary parameters/path, anonymous and cross-origin access before network',async()=>{
 let count=0;const no=async()=>{count++;throw Error('no network')}
 const cases=[
  [request(endpoint+'?url=https://evil.example'),400],[request(endpoint+'/anything'),400],
  [request(endpoint,'POST'),405],[request(endpoint,'DELETE'),405],[request(endpoint,'HEAD'),405],
  [request(endpoint,'GET',{}),401],[request(endpoint,'GET',{authorization:'Bearer fixture',origin:'https://evil.example'}),403],
  [request(endpoint,'GET',{cookie:'fixture=yes','sec-fetch-site':'same-site'}),403],
 ]
 for(const [req,status] of cases)assert.equal((await releaseStatus(req,no)).status,status)
 assert.equal(count,0)
})
test('admin denial, malformed identity, redirect or outage fail closed and never query providers',async()=>{
 for(const [upstream,expected] of [[json({},403),403],[json({},401),401],[json({customer:{id:'customer'}}),403],[json({user:{id:' '}}),403],[new Response(null,{status:302,headers:{location:'https://evil.example'}}),503],[json({},503),503]]){
   let count=0;const f=async(url,init)=>{count++;assert.equal(url,'https://popitry-mercur-api.onrender.com/admin/users/me');assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');return upstream}
   assert.equal((await releaseStatus(request(),f)).status,expected);assert.equal(count,1)
 }
 let count=0;const f=async()=>{count++;throw new Error('Network failure')}
 assert.equal((await releaseStatus(request(),f)).status,503);assert.equal(count,1)
})
test('provider and health results are distinct, exact head only, no credentials forwarded',async()=>{
 const called=[]
 const f=async(url,init)=>{
  called.push(url);assert.equal(init.method,'GET');assert.equal(init.redirect,'manual')
  if(url.endsWith('/admin/users/me')){assert.equal(new Headers(init.headers).get('authorization'),'Bearer fixture');assert.equal(new Headers(init.headers).get('cookie'),'fixture=yes');return json({user:{id:'admin'}})}
  assert.equal(new Headers(init.headers).get('authorization'),null);assert.equal(new Headers(init.headers).get('cookie'),null)
  if(url.includes('popitry-ecommerce'))return json({},404)
  if(url.endsWith('/main')||url.endsWith('/master'))return json({commit:{sha:head}})
  if(url.includes('/pulls?'))return json([{number:42,head:{sha:head},body:'untrusted'}])
  if(url.includes('/actions/runs?'))return json({workflow_runs:[{id:1,status:'completed',head_sha:head,conclusion:'success'},{id:2,status:'completed',head_sha:'b'.repeat(40),conclusion:'success'}]})
  if(url.includes('popitry-seller-web'))return json({},503)
  return json({},200)
 }
 const r=await releaseStatus(request(endpoint,'GET',{authorization:'Bearer fixture',cookie:'fixture=yes','sec-fetch-site':'same-origin'}),f)
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store')
 const data=await r.json();assert.equal(data.actionsEnabled,false);assert.equal(data.providerDeployment,'unverified')
 assert.equal(data.repos[1].visibility,'unavailable');assert.equal(data.repos[1].runs,null)
 assert.equal(data.repos[0].runs.length,1);assert.equal(data.repos[0].openPulls[0].number,42)
 assert.equal(data.hosts[0].deployment,'unverified');assert.equal(data.hosts[1].httpStatus,503);assert.equal(data.hosts[1].reachable,false)
 assert.equal(JSON.stringify(data).includes('untrusted'),false);assert.equal(JSON.stringify(data).includes('Bearer fixture'),false)
 assert.ok(called.every(url=>url.startsWith('https://api.github.com/repos/popitrycompny-cpu/')||['https://popitry-mercur-api.onrender.com/admin/users/me','https://popitry-plus.popitrycompny.workers.dev/','https://popitry-seller-web.pages.dev/','https://popitry-mercur-admin.pages.dev/','https://popitry-mercur-api.onrender.com/health'].includes(url)))
})
test('partial provider read failure does not become zero or erase a verified branch',async()=>{
 const f=async(url,init)=>{
  assert.equal(init.method,'GET')
  if(url.endsWith('/admin/users/me'))return json({user:{id:'admin'}})
  if(url.endsWith('/main')||url.endsWith('/master'))return json({commit:{sha:head}})
  if(url.includes('/pulls?'))return json([],200)
  if(url.includes('/actions/runs?'))return json({},403)
  throw new Error('host unreachable')
 }
 const r=await releaseStatus(request(),f),data=await r.json()
 assert.equal(data.repos[0].sha,head);assert.equal(data.repos[0].prCount,0);assert.deepEqual(data.repos[0].openPulls,[])
 assert.equal(data.repos[0].runs,null);assert.ok(data.repos[0].reason)
 assert.ok(data.hosts.every(x=>x.httpStatus===null&&x.reachable===null))
})
test('legitimate empty exact-head CI is distinct from unavailable provider',async()=>{
 const f=async(url)=>{
  if(url.endsWith('/admin/users/me'))return json({user:{id:'admin'}})
  if(url.endsWith('/main')||url.endsWith('/master'))return json({commit:{sha:head}})
  if(url.includes('/pulls?'))return json([],200)
  if(url.includes('/actions/runs?'))return json({workflow_runs:[]},200)
  return json({},200)
 }
 const data=await (await releaseStatus(request(),f)).json()
 assert.deepEqual(data.repos[0].runs,[]);assert.equal(data.repos[0].reason,null);assert.equal(data.actionsEnabled,false)
})

test('malformed provider rows do not turn into a falsely empty list',async()=>{
 const f=async(url)=>{
  if(url.endsWith('/admin/users/me'))return json({user:{id:'admin'}})
  if(url.endsWith('/main')||url.endsWith('/master'))return json({commit:{sha:head}})
  if(url.includes('/pulls?'))return json([{number:"bad"}],200)
  if(url.includes('/actions/runs?'))return json({workflow_runs:[{id:1,head_sha:"bad"}]},200)
  return json({},200)
 }
 const data=await (await releaseStatus(request(),f)).json()
 assert.equal(data.repos[0].sha,head)
 assert.equal(data.repos[0].openPulls,null);assert.equal(data.repos[0].prCount,null);assert.equal(data.repos[0].runs,null)
})
