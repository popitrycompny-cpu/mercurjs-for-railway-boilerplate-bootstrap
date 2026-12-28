import assert from 'node:assert/strict'
import {test} from 'node:test'
import {protectedReads, readStaging, verifyStagingIdentity,validateIdentity} from '../scripts/staging-render-independence.mjs'
const owner={id:'isolated-owner',role:'super_admin'}
const valid={user:{...owner,status:'active',isActive:true,isBanned:false}}
const response=(code, data) => ({status:code,ok:code>=200&&code<300,headers:{get:()=> 'application/json'},json:async()=>data})
test('every allowlisted staging endpoint uses GET and exactly one fixed upstream without redirects',async()=>{
  for(const route of ['/health',...protectedReads]){
    await readStaging(route,{fetcher:async(url,opts)=>{
      assert.equal(url,'https://nzgghluxbfxcvzbfwjfk.supabase.co/functions/v1/adminium-api'+route)
      assert.equal(opts.method,'GET'); assert.equal(opts.redirect,'error')
      assert.equal(opts.cache,'no-store'); assert.equal(opts.headers.authorization,undefined)
      return response(401,{})
    }})
  }
})
test('rejects native Medusa, login, bootstrap, mutation and arbitrary host/path/query routes',async()=>{
 for(const route of ['/auth/user/emailpass','/admin/users/me','/api/auth/login','/api/auth/bootstrap','/api/flutter-canvas/publish','https://outside.invalid','/api/settings?page=1','/../health']){
  await assert.rejects(readStaging(route,{fetcher:()=>assert.fail('unexpected fetch')}),/unmapped/)
 }
})
test('existing verified identity must match exact role and ID',async()=>{
 assert.deepEqual(await verifyStagingIdentity(owner,{token:'fixture-only',fetcher:async(u,o)=>{
 assert.equal(o.headers.authorization,'Bearer fixture-only'); return response(200,valid)
 }}),owner)
 for (const user of [{...valid.user,id:'different'},{...valid.user,role:'staff'},{...valid.user,role:'customer'},{...valid.user,status:'frozen'},{...valid.user,isActive:false},{...valid.user,isBanned:true}]){
 assert.throws(()=>validateIdentity({user},owner),/not verified/)
 }
 assert.throws(()=>validateIdentity(valid,{}),/not verified/)
})
test('auth denial never becomes an authenticated empty or ready response',async()=>{
 for(const status of [401,403]){
 await assert.rejects(verifyStagingIdentity(owner,{fetcher:async()=>response(status,{})}),/session rejected/)
 }
 await assert.rejects(verifyStagingIdentity(owner,{fetcher:async()=>response(503,{})}),/unavailable/)
 await assert.rejects(verifyStagingIdentity(owner,{fetcher:async()=>response(200,{})}),/not verified/)
})
test('non-JSON and failed redirect/transport are not treated as healthy',async()=>{
 await assert.rejects(readStaging('/health',{fetcher:async()=>({...response(200,{}),headers:{get:()=> 'text/html'}})}),/non-JSON/)
 await assert.rejects(readStaging('/api/auth/me',{fetcher:async()=>{throw Error('network')}}),/network/)
})
