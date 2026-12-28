import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readPayoutReview,readPayoutDecision} from '../src/lib/popitry-finance-records.ts'
const row={id:'p1',kind:'payouts',status:'pending',amount:'60.0000',currency:'TRY',sellerId:'s',storeId:'st',processedAt:null,createdAt:null,hasBankDetails:true,hasTransactionReference:false}
const review={id:'p1',status:'pending',revision:'0',amount:'60.00',currency:'TRY',eligibleRequest:true,canApprove:true,canReject:true,canMarkPaid:false}
test('payout review only shows validated expected amount and cannot mark paid',()=>{
 const v=readPayoutReview({success:true,data:review},row);assert.equal(v.canApprove,true);assert.throws(()=>readPayoutReview({success:true,data:{...review,canMarkPaid:true}},row));assert.throws(()=>readPayoutReview({success:true,data:{...review,amount:'61.00'}},row))
})
test('payout decision verifies persisted revision and no transfer and no paid control',()=>{
 const v=readPayoutReview({success:true,data:review},row);const data={id:'p1',status:'approved',revision:'1',amount:'60.00',currency:'TRY',transferPerformed:false}
 assert.equal(readPayoutDecision({success:true,data},v,'approved').status,'approved')
 assert.throws(()=>readPayoutDecision({success:true,data:{...data,transferPerformed:true}},v,'approved'))
 const s=readFileSync(new URL('../src/components/popitry-finance-records.tsx',import.meta.url),'utf8');assert.match(s,/Onayla \(transfer değil\)/);assert.doesNotMatch(s,/decidePayout\("paid"\)/)
})
