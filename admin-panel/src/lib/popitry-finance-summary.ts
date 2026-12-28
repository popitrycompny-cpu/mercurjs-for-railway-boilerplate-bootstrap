export const financeMapFields = ["orderRevenueByCurrency","financeGrossByCurrency","commissionsByCurrency","sellerNetByCurrency","pendingPayoutByCurrency","paidPayoutByCurrency","succeededRefundByCurrency"] as const
export const financeCountFields = ["paidOrderCount","financeRecordCount","ledgerEntryCount","payoutRequestCount","pendingPayoutCount","succeededRefundCount","pendingRefundCount","paidOrderUnverifiedCount","paidClosedOrderCount","financeUnverifiedCount","payoutUnverifiedCount","refundUnverifiedCount"] as const
type FinanceMapField = typeof financeMapFields[number]
type FinanceCountField = typeof financeCountFields[number]
export type FinanceSnapshot = {schemaVersion:2;asOf:string} & Record<FinanceMapField,Record<string,string>> & Record<FinanceCountField,number>
const plain = (value:unknown): value is Record<string,unknown> => value!==null && typeof value==="object" && !Array.isArray(value)
export function readFinanceSnapshot(response:unknown):FinanceSnapshot {
  if(!plain(response)||response.success!==true||!plain(response.summary))throw new Error("Finans özeti doğrulanamadı.")
  const data=response.summary
  if(data.schemaVersion!==2||typeof data.asOf!=="string"||!Number.isFinite(Date.parse(data.asOf)))throw new Error("Finans özeti sürümü doğrulanamadı.")
  const counts={} as Record<FinanceCountField,number>
  const maps={} as Record<FinanceMapField,Record<string,string>>
  for(const key of financeCountFields){
    const count=data[key]
    if(typeof count!=="number"||!Number.isSafeInteger(count)||count<0)throw new Error("Finans kayıt sayısı doğrulanamadı.")
    counts[key]=count
  }
  if(counts.pendingPayoutCount>counts.payoutRequestCount||counts.paidOrderUnverifiedCount>counts.paidOrderCount||counts.paidClosedOrderCount>counts.paidOrderCount||counts.financeUnverifiedCount>counts.financeRecordCount||counts.payoutUnverifiedCount>counts.payoutRequestCount)throw new Error("Finans kayıtları tutarsız.")
  for(const key of financeMapFields){
    const map=data[key]
    if(!plain(map)||Object.keys(map).length>200)throw new Error("Para birimi özeti doğrulanamadı.")
    maps[key]={}
    for(const [currency,amount] of Object.entries(map)){
      if(!/^[A-Z]{3}$/.test(currency)||typeof amount!=="string"||! /^-?\d{1,40}(?:\.\d{1,4})?$/.test(amount))throw new Error("Finans tutarı doğrulanamadı.")
      if(["orderRevenueByCurrency","pendingPayoutByCurrency","paidPayoutByCurrency","succeededRefundByCurrency"].includes(key)&&amount.startsWith("-"))throw new Error("Finans tutarı doğrulanamadı.")
      maps[key][currency]=amount
    }
  }
  return {schemaVersion:2,asOf:data.asOf,...counts,...maps}
}
export function formatExactFinanceAmount(value:string):string {
  if(!/^-?\d{1,40}(?:\.\d{1,4})?$/.test(value))return "Doğrulanamadı"
  const negative=value.startsWith("-")
  const [whole,fraction=""]=value.replace(/^-/,"").split(".")
  const grouped=whole.replace(/\B(?=(\d{3})+(?!\d))/g,".")
  return (negative?"-":"")+grouped+","+fraction.padEnd(2,"0")
}
