export const ORDER_PAGE_SIZE=12
export const ORDER_FILTERS=["","pending","confirmed","processing","preparing","awaiting_payment","partially_shipped","shipped","delivered","cancelled","canceled","refunded","returned"] as const
type Common={id:string;_id:string;orderNumber:string|null;status:string;paymentStatus:string|null;paymentMethod:string|null;currency:string|null;totalAmount:string|null;createdAt:string|null;updatedAt:string|null}
export type AdminOrder=Common&{itemCount:number;sellerCount:number;storeCount:number;unknownSellerLineCount:number;unknownStoreLineCount:number;shipmentCount:number;canManageParentStatus:boolean;canCancelParent:boolean;canConfirmCashOnDelivery:boolean}
type Item={id:string;orderId:string;productId:string|null;sellerId:string|null;storeId:string|null;name:string|null;sku:string|null;quantity:number;unitPrice:string|null;lineTotal:string|null;fulfillmentStatus:string|null}
type Shipment={id:string;orderId:string;orderItemId:string|null;sellerId:string|null;carrier:string|null;trackingNumber:string|null;status:string|null;shippedAt:string|null;deliveredAt:string|null;estimatedDeliveryAt:string|null}
export type AdminOrderDetail=Common&{subtotal:string|null;shippingCharge:string|null;itemCount:number;shipmentCount:number;items:Item[];shipments:Shipment[];canReadFulfillmentContact:boolean}
export type FulfillmentContact={orderId:string;updatedAt:string;recipientName:string;phone:string;addressLine:string;city:string;district:string|null;postalCode:string|null;countryCode:string}
type OrderPage={success:true;schemaVersion:1;data:AdminOrder[];total:number;page:number;limit:number;totalPages:number}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)
const fail=()=>new Error("Sipariş bilgisi doğrulanamadı.")
function text(v:unknown,max=200):string|null{if(v===null)return null;if(typeof v!=="string"||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw fail();return v}
function id(v:unknown):string{const s=text(v);if(!s)throw fail();return s}
function stamp(v:unknown):string|null{const s=text(v,80);if(s!==null&&!Number.isFinite(Date.parse(s)))throw fail();return s}
function count(v:unknown):number{if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw fail();return v}
function amount(v:unknown):string|null{if(v===null)return null;if(typeof v!=="string"||! /^\d{1,40}(?:\.\d{1,4})?$/.test(v))throw fail();return v}
function currency(v:unknown):string|null{if(v===null)return null;if(typeof v!=="string"||! /^[A-Z]{3}$/.test(v))throw fail();return v}
function common(v:Record<string,unknown>):Common{const orderId=id(v.id);if(v._id!==orderId)throw fail();return {id:orderId,_id:orderId,orderNumber:text(v.orderNumber),status:text(v.status,80)??"unknown",paymentStatus:text(v.paymentStatus,80),paymentMethod:text(v.paymentMethod,80),currency:currency(v.currency),totalAmount:amount(v.totalAmount),createdAt:stamp(v.createdAt),updatedAt:stamp(v.updatedAt)}}
export function orderPagePath(page:number,search:string,status:string,limit=ORDER_PAGE_SIZE):string{
 if(!Number.isSafeInteger(page)||page<1||page>100000||!Number.isSafeInteger(limit)||limit<1||limit>50||search.trim().length>120||/[\u0000-\u001f\u007f]/.test(search)||!ORDER_FILTERS.some(s=>s===status))throw fail()
 const p=new URLSearchParams({page:String(page),limit:String(limit)})
 if(search.trim())p.set("search",search.trim());if(status)p.set("status",status)
 return "/api/orders?"+p.toString()
}
export function readOrderPage(v:unknown,page:number,limit=ORDER_PAGE_SIZE,status=""):OrderPage{
 if(!obj(v)||v.success!==true||v.schemaVersion!==1||v.page!==page||v.limit!==limit||!obj(v.pagination)||!Array.isArray(v.data))throw fail()
 const total=count(v.total),totalPages=Math.max(1,Math.ceil(total/limit))
 if(v.pagination.total!==total||v.pagination.page!==page||v.pagination.limit!==limit||v.pagination.totalPages!==totalPages||v.data.length!==Math.min(limit,Math.max(0,total-(page-1)*limit)))throw fail()
 const seen=new Set<string>()
 const data=v.data.map((r):AdminOrder=>{
  if(!obj(r))throw fail()
  const row=common(r),itemCount=count(r.itemCount),sellerCount=count(r.sellerCount),storeCount=count(r.storeCount),unknownSellerLineCount=count(r.unknownSellerLineCount),unknownStoreLineCount=count(r.unknownStoreLineCount),shipmentCount=count(r.shipmentCount)
  if(seen.has(row.id)||status&&row.status!==status||sellerCount+unknownSellerLineCount>itemCount||storeCount+unknownStoreLineCount>itemCount||typeof r.canManageParentStatus!=="boolean"||typeof r.canCancelParent!=="boolean"||typeof r.canConfirmCashOnDelivery!=="boolean")throw fail()
  if(r.canManageParentStatus&&(!row.updatedAt||itemCount<1||sellerCount!==1||storeCount!==1||unknownSellerLineCount||unknownStoreLineCount||!["pending","confirmed","processing","preparing","shipped"].includes(row.status)))throw fail()
  if(r.canCancelParent&&(!r.canManageParentStatus||row.paymentMethod!=="cash_on_delivery"||!["pending","unpaid"].includes(row.paymentStatus??"")||!["pending","confirmed","processing","preparing"].includes(row.status)))throw fail()
  if(r.canConfirmCashOnDelivery&&(!row.updatedAt||!row.currency||!row.totalAmount||/^0+(?:\.0+)?$/.test(row.totalAmount)||row.paymentMethod!=="cash_on_delivery"||row.paymentStatus!=="pending"||row.status!=="delivered"||itemCount<1||unknownSellerLineCount||unknownStoreLineCount))throw fail()
  seen.add(row.id);return {...row,itemCount,sellerCount,storeCount,unknownSellerLineCount,unknownStoreLineCount,shipmentCount,canManageParentStatus:r.canManageParentStatus,canCancelParent:r.canCancelParent,canConfirmCashOnDelivery:r.canConfirmCashOnDelivery}
 })
 return {success:true,schemaVersion:1,data,total,page,limit,totalPages}
}
export function permittedOrderTransitions(row:AdminOrder):string[]{
 if(!row.canManageParentStatus)return []
 if(row.status==="pending"||row.status==="confirmed")return row.canCancelParent?["processing","cancelled"]:["processing"]
 if(row.status==="processing"||row.status==="preparing")return row.canCancelParent?["shipped","cancelled"]:["shipped"]
 if(row.status==="shipped")return ["delivered"]
 return []
}
export function orderDetailPath(row:AdminOrder):string{return "/api/orders/"+encodeURIComponent(id(row.id))+"/details"}
export function readOrderDetail(v:unknown,expected:AdminOrder):AdminOrderDetail{
 if(!obj(v)||v.success!==true||v.schemaVersion!==1||!obj(v.data))throw fail()
 const r=v.data,row=common(r),itemCount=count(r.itemCount),shipmentCount=count(r.shipmentCount)
 if(row.id!==expected.id||row.updatedAt!==expected.updatedAt||itemCount!==expected.itemCount||shipmentCount!==expected.shipmentCount||itemCount>200||shipmentCount>200||!Array.isArray(r.items)||!Array.isArray(r.shipments)||r.items.length!==itemCount||r.shipments.length!==shipmentCount||typeof r.canReadFulfillmentContact!=="boolean")throw fail()
 const itemIds=new Set<string>(),shipIds=new Set<string>()
 const items=r.items.map((i):Item=>{
  if(!obj(i)||i.orderId!==row.id)throw fail();const key=id(i.id),quantity=count(i.quantity);if(itemIds.has(key)||quantity<1)throw fail();itemIds.add(key)
  return {id:key,orderId:row.id,productId:text(i.productId),sellerId:text(i.sellerId),storeId:text(i.storeId),name:text(i.name,300),sku:text(i.sku),quantity,unitPrice:amount(i.unitPrice),lineTotal:amount(i.lineTotal),fulfillmentStatus:text(i.fulfillmentStatus,80)}
 })
 const lines=new Map(items.map(i=>[i.id,i]))
 const shipments=r.shipments.map((s):Shipment=>{
  if(!obj(s)||s.orderId!==row.id)throw fail();const key=id(s.id),orderItemId=text(s.orderItemId),sellerId=text(s.sellerId)
  if(shipIds.has(key)||orderItemId!==null&&(!lines.has(orderItemId)||sellerId!==null&&lines.get(orderItemId)?.sellerId!==sellerId))throw fail();shipIds.add(key)
  return {id:key,orderId:row.id,orderItemId,sellerId,carrier:text(s.carrier,120),trackingNumber:text(s.trackingNumber,120),status:text(s.status,80),shippedAt:stamp(s.shippedAt),deliveredAt:stamp(s.deliveredAt),estimatedDeliveryAt:stamp(s.estimatedDeliveryAt)}
 })
 if(r.canReadFulfillmentContact&&(!row.updatedAt||!["pending","confirmed","processing","preparing"].includes(row.status)||!(row.paymentStatus==="paid"||row.paymentMethod==="cash_on_delivery"&&["pending","unpaid"].includes(row.paymentStatus??""))||!items.some(i=>["pending","processing","preparing"].includes(i.fulfillmentStatus??""))))throw fail()
 return {...row,subtotal:amount(r.subtotal),shippingCharge:amount(r.shippingCharge),itemCount,shipmentCount,items,shipments,canReadFulfillmentContact:r.canReadFulfillmentContact}
}
export function orderContactPath(detail:AdminOrderDetail):string{
 if(!detail.canReadFulfillmentContact||!detail.updatedAt)throw fail()
 return "/api/orders/"+encodeURIComponent(id(detail.id))+"/fulfillment-contact?"+new URLSearchParams({updatedAt:detail.updatedAt}).toString()
}
export function readOrderContact(v:unknown,expected:AdminOrderDetail):FulfillmentContact{
 if(!expected.canReadFulfillmentContact||!expected.updatedAt||!obj(v)||v.success!==true||v.schemaVersion!==1||!obj(v.data))throw fail()
 const r=v.data
 if(r.orderId!==expected.id||r.updatedAt!==expected.updatedAt||r.auditConfirmed!==true)throw fail()
 const recipientName=text(r.recipientName,120),phone=text(r.phone,32),addressLine=text(r.addressLine,300),city=text(r.city,100),countryCode=text(r.countryCode,2)
 if(!recipientName||!phone||! /^[+0-9 ()-]+$/.test(phone)||phone.replace(/\D/g,"").length<7||phone.replace(/\D/g,"").length>15||!addressLine||!city||!countryCode||! /^[A-Z]{2}$/.test(countryCode))throw fail()
 return {orderId:expected.id,updatedAt:expected.updatedAt,recipientName,phone,addressLine,city,district:text(r.district,100),postalCode:text(r.postalCode,20),countryCode}
}
export function verifiedOrderStatusChange(response:unknown,order:AdminOrder,status:string):void{
 if(!obj(response)||response.success!==true||response.schemaVersion!==1||!obj(response.data)||response.data.id!==order.id||response.data.status!==status||typeof response.data.updatedAt!=="string"||response.data.updatedAt===order.updatedAt)throw fail()
}
export function verifiedCashOnDeliveryConfirmation(response:unknown,order:AdminOrder):void{
 if(!obj(response)||response.success!==true||response.schemaVersion!==1||!obj(response.data)||response.data.id!==order.id||response.data.paymentStatus!=="paid"||response.data.paymentMethod!=="cash_on_delivery"||response.data.status!=="delivered"||typeof response.data.updatedAt!=="string"||response.data.updatedAt===order.updatedAt||response.data.currency!==order.currency||amount(response.data.totalAmount)!==order.totalAmount)throw fail()
}
