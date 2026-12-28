export type FinanceRecordKind = "finance" | "payouts"
export const FINANCE_PAGE_SIZE=25
type CommonRow={id:string;sellerId:string|null;status:string|null;createdAt:string|null;amount:string|null;currency:string|null}
export type FinanceRecord=CommonRow & {kind:"finance";orderId:string|null;recordType:string|null;commissionAmount:string|null;netAmount:string|null}
export type PayoutRecord=CommonRow & {kind:"payouts";storeId:string|null;processedAt:string|null;hasBankDetails:boolean;hasTransactionReference:boolean}
export type FinanceRecordRow=FinanceRecord|PayoutRecord
export type FinancePage={page:number;limit:number;total:number;totalPages:number;data:FinanceRecordRow[]}
export type BankDetail={id:string;status:string;iban:string;amount:string;currency:string}
const isObject=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)
const fail=()=>new Error("Finans kaydı doğrulanamadı.")
function text(v:unknown,max=250):string|null{
  if(v===null)return null
  if(typeof v!=="string"||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw fail()
  return v
}
function requiredId(v:unknown):string{
  const id=text(v,200)
  if(!id)throw fail()
  return id
}
function count(v:unknown):number{
  if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw fail()
  return v
}
function timestamp(v:unknown):string|null{
  const s=text(v)
  if(s!==null&&!Number.isFinite(Date.parse(s)))throw fail()
  return s
}
function amount(v:unknown):string|null{
  if(v===null)return null
  if(typeof v!=="string"||! /^-?\d{1,40}(?:\.\d{1,4})?$/.test(v))throw fail()
  return v
}
function currency(v:unknown):string|null{
  if(v===null)return null
  if(typeof v!=="string"||! /^[A-Z]{3}$/.test(v))throw fail()
  return v
}
function row(v:unknown,kind:FinanceRecordKind):FinanceRecordRow{
  if(!isObject(v))throw fail()
  const id=requiredId(v.id)
  if(v._id!==id)throw fail()
  const base={id,sellerId:text(v.sellerId),status:text(v.status,80),createdAt:timestamp(v.createdAt),amount:amount(v.amount),currency:currency(v.currency)}
  if(kind==="finance")return {...base,kind,orderId:text(v.orderId),recordType:text(v.recordType,80),commissionAmount:amount(v.commissionAmount),netAmount:amount(v.netAmount)}
  if(typeof v.hasBankDetails!=="boolean"||typeof v.hasTransactionReference!=="boolean")throw fail()
  return {...base,kind,storeId:text(v.storeId),processedAt:timestamp(v.processedAt),hasBankDetails:v.hasBankDetails,hasTransactionReference:v.hasTransactionReference}
}
export function financePagePath(kind:FinanceRecordKind,page:number,search:string,status:string,limit=FINANCE_PAGE_SIZE):string{
  if(!["finance","payouts"].includes(kind)||!Number.isSafeInteger(page)||page<1||page>100000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw fail()
  const q=search.trim(),state=status.trim()
  if(q.length>120||state.length>40||/[\u0000-\u001f\u007f]/.test(q+state))throw fail()
  const params=new URLSearchParams({page:String(page),limit:String(limit)})
  if(q)params.set("search",q)
  if(state)params.set("status",state)
  return (kind==="finance"?"/api/finance/records":"/api/payouts")+"?"+params.toString()
}
export function readFinancePage(v:unknown,kind:FinanceRecordKind,page:number,limit=FINANCE_PAGE_SIZE):FinancePage{
  if(!isObject(v)||v.schemaVersion!==1||v.kind!==kind||v.page!==page||v.limit!==limit||!isObject(v.pagination)||!Array.isArray(v.data))throw fail()
  const total=count(v.total),totalPages=Math.max(1,Math.ceil(total/limit))
  if(v.pagination.total!==total||v.pagination.totalPages!==totalPages||v.pagination.page!==page||v.pagination.limit!==limit||
    v.data.length!==Math.min(limit,Math.max(0,total-(page-1)*limit)))throw fail()
  const data=v.data.map(r=>row(r,kind))
  if(new Set(data.map(r=>r.id)).size!==data.length)throw fail()
  return {page,limit,total,totalPages,data}
}
export function mayReadBankDetail(row:PayoutRecord):boolean{
  return row.hasBankDetails&&row.amount!==null&&row.currency!==null&&!row.amount.startsWith("-")&&
    !/^0+(?:\.0+)?$/.test(row.amount)&&row.status!==null&&["pending","approved","processing"].includes(row.status)&&/^[A-Za-z0-9_-]{1,200}$/.test(row.id)
}
export function payoutBankDetailPath(row:PayoutRecord):string{
  if(!mayReadBankDetail(row))throw fail()
  return "/api/payouts/"+encodeURIComponent(row.id)+"/bank-detail"
}
function units(v:string):bigint{
  const negative=v.startsWith("-"),[whole,part=""]=v.replace(/^-/,"").split(".")
  return (negative?-1n:1n)*(BigInt(whole)*10000n+BigInt(part.padEnd(4,"0")))
}
export function readBankDetail(v:unknown,expected:PayoutRecord):BankDetail{
  if(!mayReadBankDetail(expected)||!isObject(v)||v.schemaVersion!==1||v.success!==true||!isObject(v.data))throw fail()
  const d=v.data,id=requiredId(d.id),status=text(d.status,80),money=amount(d.amount),code=currency(d.currency)
  // If the payout changed after the list was read, do not disclose; refresh.
  if(id!==expected.id||status!==expected.status||status===null||money===null||expected.amount===null||
    units(money)!==units(expected.amount)||code===null||code!==expected.currency)throw fail()
  const iban=text(d.iban,80)
  if(iban===null||! /^[A-Za-z0-9 ]{8,80}$/.test(iban))throw fail()
  return {id,status,iban,amount:money,currency:code}
}

export type PayoutReview={id:string;revision:string;status:string;amount:string;currency:string;eligibleRequest:boolean;canApprove:boolean;canReject:boolean;canMarkPaid:false}
export function readPayoutReview(value:unknown,expected:PayoutRecord):PayoutReview{
 if(!isObject(value)||value.success!==true||!isObject(value.data))throw fail()
 const v=value.data,id=requiredId(v.id),state=text(v.status),money=amount(v.amount),code=currency(v.currency)
 if(id!==expected.id||state!==expected.status||state===null||money===null||expected.amount===null||units(money)!==units(expected.amount)||code!==expected.currency||code===null||
  typeof v.revision!=="string"||!/^\d+$/.test(v.revision)||typeof v.eligibleRequest!=="boolean"||typeof v.canApprove!=="boolean"||typeof v.canReject!=="boolean"||v.canMarkPaid!==false||
  (v.canApprove||v.canReject)&&(!v.eligibleRequest||state!=="pending"||code!=="TRY"))throw fail()
 return {id,revision:v.revision,status:state,amount:money,currency:code,eligibleRequest:v.eligibleRequest,canApprove:v.canApprove,canReject:v.canReject,canMarkPaid:false}
}
export function readPayoutDecision(value:unknown,expected:PayoutReview,status:"approved"|"rejected"){
 if(!isObject(value)||value.success!==true||!isObject(value.data))throw fail()
 const row=value.data,money=amount(row.amount)
 if(row.id!==expected.id||row.status!==status||typeof row.revision!=="string"||!/^\d+$/.test(row.revision)||BigInt(row.revision)<=BigInt(expected.revision)||
  money===null||units(money)!==units(expected.amount)||row.currency!==expected.currency||row.transferPerformed!==false)throw fail()
 return row
}
