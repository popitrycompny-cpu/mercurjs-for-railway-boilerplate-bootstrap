const dashboardFields = ["totalProducts","totalOrders","totalUsers","totalCustomers","totalStores","pendingOrders","lowStockProducts","unknownStockProducts"] as const
const analyticsFields = ["orderCount","paidOrderCount","cancelledOrderCount","paidOrderUnverifiedCount","paidClosedOrderCount","newUserCount","newSellerCount","newCustomerCount","productCount","lowStockProductCount","unknownStockProductCount","storeCount","unverifiedPaidLineCount"] as const
type DashboardCounts = Record<typeof dashboardFields[number],number>
type AnalyticsCounts = Record<typeof analyticsFields[number],number>
export type DashboardSnapshot = {schemaVersion:2;asOf:string;stats:DashboardCounts}
export type AnalyticsSnapshot = AnalyticsCounts & {schemaVersion:2;asOf:string;rangeDays:number;rangeStart:string;rangeEnd:string;salesByCurrency:Record<string,string>}
const record=(value:unknown):value is Record<string,unknown> => value!==null&&typeof value==="object"&&!Array.isArray(value)
function count(value:unknown):number {
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw new Error("Kayıt sayısı doğrulanamadı.")
  return value
}
function stamp(value:unknown):string {
  if(typeof value!=="string"||!Number.isFinite(Date.parse(value)))throw new Error("Veri zamanı doğrulanamadı.")
  return value
}
function money(value:unknown):Record<string,string> {
  if(!record(value)||Object.keys(value).length>200)throw new Error("Para birimi tutarları doğrulanamadı.")
  const output:Record<string,string>={}
  for(const [currency,amount] of Object.entries(value)){
    if(!/^[A-Z]{3}$/.test(currency)||typeof amount!=="string"||! /^\d{1,40}(?:\.\d{1,4})?$/.test(amount))throw new Error("Para birimi tutarı doğrulanamadı.")
    output[currency]=amount
  }
  return output
}
function rows(value:unknown):Record<string,number> {
  if(!record(value)||Object.keys(value).length>500)throw new Error("Kayıt durumları doğrulanamadı.")
  return Object.fromEntries(Object.entries(value).map(([key,n])=>{
    if(!/^[a-z][a-z0-9_-]{0,39}$/.test(key)&&!/^[A-Z]{3}$/.test(key))throw new Error("Kayıt grubu doğrulanamadı.")
    return [key,count(n)]
  }))
}
const sum=(value:Record<string,number>)=>count(Object.values(value).reduce((a,b)=>a+b,0))
export function readDashboardSnapshot(value:unknown):DashboardSnapshot {
  if(!record(value)||value.schemaVersion!==2||!record(value.stats))throw new Error("Yönetim paneli verisi doğrulanamadı.")
  const stats={} as DashboardCounts
  for(const key of dashboardFields)stats[key]=count(value.stats[key])
  if(stats.totalCustomers>stats.totalUsers||stats.pendingOrders>stats.totalOrders||stats.lowStockProducts+stats.unknownStockProducts>stats.totalProducts)throw new Error("Yönetim paneli verileri tutarsız.")
  return {schemaVersion:2,asOf:stamp(value.asOf),stats}
}
export function readAnalyticsSnapshot(response:unknown,days:number):AnalyticsSnapshot {
  if(!record(response)||response.success!==true||!record(response.analytics))throw new Error("Satış analitiği doğrulanamadı.")
  const value=response.analytics
  if(value.schemaVersion!==2||value.rangeDays!==days||!Number.isSafeInteger(days)||days<7||days>365)throw new Error("Analitik aralığı doğrulanamadı.")
  const rangeStart=stamp(value.rangeStart),rangeEnd=stamp(value.rangeEnd),asOf=stamp(value.asOf)
  const start=Date.parse(rangeStart),end=Date.parse(rangeEnd)
  if(end-start!==days*86400000||start%86400000!==0||Date.parse(asOf)<start||Date.parse(asOf)>=end)throw new Error("Analitik tarihleri tutarsız.")
  const counts={} as AnalyticsCounts
  for(const key of analyticsFields)counts[key]=count(value[key])
  if(counts.paidOrderCount>counts.orderCount||counts.cancelledOrderCount>counts.orderCount||counts.paidClosedOrderCount>counts.paidOrderCount||
    counts.paidOrderUnverifiedCount>counts.paidOrderCount||counts.newCustomerCount+counts.newSellerCount>counts.newUserCount||
    counts.lowStockProductCount+counts.unknownStockProductCount>counts.productCount)throw new Error("Analitik kayıtları tutarsız.")
  const salesByCurrency=money(value.salesByCurrency),paidByCurrency=rows(value.paidOrderCountByCurrency)
  const keys=Object.keys(salesByCurrency).sort().join(",")
  if(keys!==Object.keys(paidByCurrency).sort().join(",")||keys!==Object.keys(money(value.averageOrderValueByCurrency)).sort().join(",")||
    sum(paidByCurrency)+counts.paidOrderUnverifiedCount!==counts.paidOrderCount||sum(rows(value.orderStatusCounts))!==counts.orderCount||
    sum(rows(value.paymentStatusCounts))!==counts.orderCount||sum(rows(value.productStatusCounts))!==counts.productCount||sum(rows(value.storeStatusCounts))!==counts.storeCount)throw new Error("Analitik toplamları tutarsız.")
  return {...counts,schemaVersion:2,asOf,rangeDays:days,rangeStart,rangeEnd,salesByCurrency}
}
