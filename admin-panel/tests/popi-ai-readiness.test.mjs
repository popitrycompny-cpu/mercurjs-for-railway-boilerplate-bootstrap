import test from 'node:test'
import assert from 'node:assert/strict'
import { describePopiReadiness, requirePopiSave, describePopiTest, requirePopiReply } from '../src/lib/popi-ai-readiness.ts'

const config={enabled:true,has_secret:true,base_url:'https://provider.example.test/v1',model:'configured-model',updated_at:'2026-12-28T00:00:00Z'}
test('only actual complete saved settings can be described as configured; no ready claim',()=>{
  for(const row of [undefined,{...config,enabled:false},{...config,has_secret:false},{...config,model:''},{...config,base_url:''}]){
    const state=describePopiReadiness(row)
    assert.equal(state.color,'grey')
    assert.notEqual(state.label,'Sağlayıcı HTTP testi başarılı')
  }
  assert.equal(describePopiReadiness(config).label,'Yapılandırıldı · test edilmedi')
})
test('even successful HTTP test is stale if settings changed later or its timestamps are unknown',()=>{
  for(const last_tested_at of [undefined,'invalid','2026-12-27T23:59:00Z']){
    assert.equal(describePopiReadiness({...config,last_test_status:'ok',last_tested_at}).label,'Önceki test · güncel değil')
  }
  assert.equal(describePopiReadiness({...config,updated_at:null,last_test_status:'ok',last_tested_at:'2026-12-28T00:00:00Z'}).label,'Önceki test · güncel değil')
  const fresh=describePopiReadiness({...config,last_test_status:'ok',last_tested_at:'2026-12-28T00:01:00Z'})
  assert.equal(fresh.label,'Sağlayıcı HTTP testi başarılı')
  assert.match(fresh.detail,/model|sohbet/i)
  assert.equal(describePopiReadiness({...config,last_test_status:'error',last_tested_at:'2026-12-28T00:01:00Z'}).color,'red')
  assert.equal(describePopiReadiness({...config,last_test_status:'unknown',last_tested_at:'2026-12-28T00:01:00Z'}).color,'grey')
})
test('save confirmation requires safe API result for actual Popi record, not arbitrary HTTP success',()=>{
  for(const response of [{},{success:false},{success:true},{success:true,integration:{...config,integration_key:'other'}},{success:true,integration:{...config,integration_key:'popi',has_secret:false}}]){
    assert.throws(()=>requirePopiSave(response),/kaydı doğrulanamadı/i)
  }
  const message=requirePopiSave({success:true,integration:{...config,integration_key:'popi'}})
  assert.match(message,/Bağlantı ve sohbet henüz doğrulanmadı/)
})
test('provider test and chat fail closed without explicit success and meaningful result',()=>{
  for(const result of [{},{success:false,message:'failed'},{success:'true'}]){
    assert.throws(()=>describePopiTest(result))
    assert.throws(()=>requirePopiReply(result))
  }
  assert.match(describePopiTest({success:true}),/HTTP.*model.*sohbet/i)
  for(const content of [undefined,null,'','  ',7]) assert.throws(()=>requirePopiReply({success:true,content}))
  assert.equal(requirePopiReply({success:true,content:' Gerçek yanıt '}),'Gerçek yanıt')
})
