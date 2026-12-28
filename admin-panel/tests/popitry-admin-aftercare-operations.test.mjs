import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const s=readFileSync(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
test('aftercare list reads exact server totals and pages, does not fabricate zero on failure',()=>{
 assert.match(s,/readAftercarePage<LiveReturn>\("returns",returnPage\)/)
 assert.match(s,/readAftercarePage<LiveDispute>\("disputes",disputePage\)/)
 assert.match(s,/liveReturnsError\|\|!liveReturns\?"Doğrulanamadı"/)
 assert.match(s,/liveDisputesError\|\|!liveDisputes\?"Doğrulanamadı"/)
 assert.match(s,/formatExactFinanceAmount\(item.requestedAmount\)\} \{item.currency\}/)
})
test('return UI uses only backend-approved transitions and linked refund proof instead of arbitrary provider reference',()=>{
 assert.match(s,/actions=item.allowedStatuses.map/)
 assert.match(s,/refundTransactionId:item.refundProofId/)
 assert.match(s,/expectedStatus:item.status,expectedAt:item.updatedAt/)
 assert.match(s,/row.verifiedRefundId!==item.refundProofId/)
 assert.doesNotMatch(s,/refundReferences|Gerçek ödeme sağlayıcısı iade işlem referansı/)
 assert.match(s,/İade ürününü fiziksel olarak teslim aldığınızı onaylıyor musunuz/)
})
test('dispute UI sends observed revision, checks persisted resolution state, and only offers allowed actions',()=>{
 assert.match(s,/item.allowedStatuses.map\(status=><option/)
 assert.match(s,/row.priority!==priority\|\|!row.scopeVerified/)
 assert.match(s,/if\(!item.allowedStatuses.includes\(status\)\)return/)
 assert.match(s,/expectedStatus:item.status,expectedAt:item.updatedAt/)
})
