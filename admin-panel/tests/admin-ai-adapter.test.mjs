
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onRequest } from '../functions/api/admin-ai/[[path]].ts'
const origin='https://popitry-mercur-admin.pages.dev'
const worker='https://popitry-plus.popitrycompny.workers.dev'
const authorization='Bearer fixture-admin-token-123456'
function req(path='/api/admin-ai/chat',method='POST',headers={},body={message:'Genel geliştirme sorusu',history:[]}){
 return new Request(origin+path,{method,headers:{Origin:origin,Authorization:authorization,'Content-Type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})})
}
const invoke=(request,fetch)=>onRequest({request,env:fetch?{POPITRY_ADMIN_AI_WORKER:{fetch}}:{}})
test('admin Pages adapter rejects wrong origins, missing authorization, disabled binding, arbitrary paths and writes without network',async()=>{
 let calls=0;const no=async()=>{calls++;throw Error('Unexpected network')}
 for(const [r,status] of [[req(undefined,'POST',{Origin:'https://other.invalid'}),403],[req(undefined,'POST',{'Sec-Fetch-Site':'cross-site'}),403],[req(undefined,'POST',{Authorization:''}),401],[req('/api/admin-ai/status','POST'),405],[req('/api/admin-ai/chat','DELETE'),405],[req('/api/admin-ai/chat?target=https://other.invalid'),400],[req('/api/admin-ai/unknown'),404],[req(undefined,'POST',{}, {message:'ş'.repeat(6000),history:[]}),413]]){
  assert.equal((await invoke(r,no)).status,status)
 }
 assert.equal((await invoke(req())).status,503);assert.equal(calls,0)
})
test('admin Pages adapter uses only bound first-party Worker, passes the Adminium bearer server-to-server and strips unrelated headers',async()=>{
 let calls=0
 const out=await invoke(req(undefined,'POST',{Cookie:'private=secret','X-Api-Key':'secret','X-Custom':'private'}),async request=>{
  calls++;assert.equal(request.url,worker+'/api/admin-ai/chat');assert.equal(request.method,'POST');assert.equal(request.redirect,'manual');
  assert.equal(request.headers.get('authorization'),authorization);assert.equal(request.headers.get('origin'),origin);assert.equal(request.headers.get('cookie'),null);assert.equal(request.headers.get('x-api-key'),null);assert.equal(request.headers.get('x-custom'),null);
  assert.deepEqual(await request.json(),{message:'Genel geliştirme sorusu',history:[]});
  return Response.json({success:true,source:'workers-ai',advisoryOnly:true,content:'Yalnız öneri.',secret:'PRIVATE'})
 })
 assert.equal(out.status,200);assert.equal(calls,1);assert.equal(out.headers.get('access-control-allow-origin'),null);assert.match(out.headers.get('cache-control'),/no-store/);
 assert.deepEqual(await out.json(),{success:true,source:'workers-ai',advisoryOnly:true,content:'Yalnız öneri.'})
})
test('readiness remains configuration-only and upstream failures/redirects never become fake AI responses or leak private data',async()=>{
 let calls=0
 const read=await invoke(req('/api/admin-ai/status','GET'),async r=>{calls++;assert.equal(r.url,worker+'/api/admin-ai/status');assert.equal(r.method,'GET');return Response.json({success:true,source:'workers-ai',status:'configured',inferenceVerified:false,advisoryOnly:true,requiresAuthentication:true})})
 assert.equal(read.status,200);assert.equal((await read.json()).inferenceVerified,false)
 for(const [r,status] of [[Response.json({success:false,code:'AI_ADMIN_ROLE',message:'PRIVATE'}, {status:403}),403],[Response.json({success:false,code:'AI_MODEL_QUOTA',message:'PRIVATE'}, {status:429}),429],[new Response(null,{status:302,headers:{location:'https://other.invalid'}}),503],[Response.json({success:true,content:'PRIVATE'}),503],[Response.json({success:true,source:'workers-ai',advisoryOnly:false,content:'PRIVATE'}),503]]){
  const response=await invoke(req(),async()=>{calls++;return r});assert.equal(response.status,status);assert.doesNotMatch(await response.text(),/PRIVATE|other.invalid/)
 }
 assert.equal(calls,6)
})

test('new bounded admin-profile diagnostics pass only recognized codes and never relay redirects/raw upstream data',async()=>{
 const cases=['AI_ADMIN_PROFILE_TIMEOUT','AI_ADMIN_PROFILE_NETWORK','AI_ADMIN_PROFILE_HTTP','AI_ADMIN_PROFILE_REDIRECT','AI_ADMIN_PROFILE_CONTRACT'];
 for(const code of cases){
  const r=await invoke(req(),async()=>Response.json({success:false,code,message:'PRIVATE_UPSTREAM'}, {status:503}));
  assert.equal(r.status,503);const body=await r.json();assert.equal(body.code,code);assert.doesNotMatch(JSON.stringify(body),/PRIVATE_UPSTREAM/);
 }
 for(const response of [
   new Response(JSON.stringify({success:true,source:'workers-ai',advisoryOnly:true,content:'PRIVATE_UPSTREAM'}),{status:302,headers:{Location:'https://invalid.example/PRIVATE_UPSTREAM'}}),
   {status:0,type:'opaqueredirect',ok:false,json:async()=>{throw Error('PRIVATE_UPSTREAM')}},
   Response.json({success:false,code:'AI_ADMIN_AUTH',message:'PRIVATE_UPSTREAM'},{status:500})
 ]){
  const r=await invoke(req(),async()=>response);assert.equal(r.status,503);assert.equal((await r.json()).code,'AI_TRANSPORT');
 }
});
