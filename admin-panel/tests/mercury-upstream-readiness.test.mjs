import test from "node:test"
import assert from "node:assert/strict"
import { onRequest } from "../functions/api/[[path]].ts"
import { MERCURY_UPSTREAM_NOT_READY, withAdminAvailabilityRead } from "../src/lib/admin-access.ts"
import { readMercuryHealth } from "../src/lib/mercury-health.ts"

const html=()=>new Response("<!doctype html><title>Application loading</title>",{status:200,headers:{"content-type":"text/html; charset=utf-8"}})
const call=(path, method="GET", env={})=>onRequest({env,request:new Request("https://popitry-mercur-admin.pages.dev/api"+path,{method,headers:{"authorization":"Bearer isolated-fixture-token"},...(method==="POST"?{body:"{}"}:{})})})

test("Render 200 HTML on exact read endpoints becomes explicit 503, never a valid session/health",async (t)=>{
  const calls=[]
  t.mock.method(globalThis,"fetch",async(target,init)=>{calls.push({url:target,init});return html()})
  for(const path of ["/health","/admin/users/me"]){
    const res=await call(path)
    assert.equal(res.status,503)
    assert.equal(res.headers.get("x-popitry-mercury-unready"),"1")
    assert.equal(res.headers.get("retry-after"),"30")
    assert.equal(res.headers.get("cache-control"),"no-store")
    assert.deepEqual(await res.json(),{message:MERCURY_UPSTREAM_NOT_READY})
  }
  assert.equal(calls.length,2)
  assert.equal(calls[1].init.headers.get("authorization"),"Bearer isolated-fixture-token")
})
test("JSON success and explicit auth denials unchanged; no rewriting other routes, POST, or other upstream",async(t)=>{
  let resp
  t.mock.method(globalThis,"fetch",async()=>resp)
  resp=new Response(JSON.stringify({user:{id:"fixture"}}),{status:200,headers:{"content-type":"application/json"}})
  assert.equal((await call("/admin/users/me")).status,200)
  for(const status of [401,403,429]){
    resp=new Response("<html>denied</html>",{status,headers:{"content-type":"text/html"}})
    assert.equal((await call("/admin/users/me")).status,status)
  }
  resp=html();assert.equal((await call("/admin/users/me","POST")).status,200)
  resp=html();assert.equal((await call("/admin/products")).status,200)
  resp=html();assert.equal((await call("/health","GET",{MEDUSA_BACKEND_ORIGIN:"https://other-host.invalid"})).status,200)
  resp=new Response(JSON.stringify({message:"unavailable"}),{status:503,headers:{"content-type":"application/json"}})
  const original=await call("/health");assert.equal(original.status,503);assert.equal(original.headers.get("x-popitry-mercury-unready"),null)
})
test("user-initiated health read retries only explicit normalized loading, then validates fresh exact service JSON",async(t)=>{
  let count=0
  t.mock.method(globalThis,"fetch",async()=>{count++;return count===1?html():new Response(JSON.stringify({status:"ok",service:"popitry-mercur-api",timestamp:new Date().toISOString()}),{status:200,headers:{"content-type":"application/json"}})})
  const request=()=>call("/health")
  const result=await withAdminAvailabilityRead(()=>readMercuryHealth("https://popitry-mercur-admin.pages.dev","/api",undefined,request),undefined,100,1)
  assert.equal(count,2);assert.equal(result.service,"popitry-mercur-api")
})
