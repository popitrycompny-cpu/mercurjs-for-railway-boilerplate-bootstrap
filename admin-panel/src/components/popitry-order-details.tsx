import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"
import { formatExactFinanceAmount } from "../lib/popitry-finance-summary"
import { orderContactPath,orderDetailPath,readOrderContact,readOrderDetail } from "../lib/popitry-admin-orders"
import type { AdminOrder,AdminOrderDetail,FulfillmentContact } from "../lib/popitry-admin-orders"
type Props={session:string;order:AdminOrder;request:(session:string,path:string,method:"GET")=>Promise<unknown>;close:()=>void}
const display=(v:string|null)=>v||"Belirtilmemiş"
const money=(v:string|null,currency:string|null)=>v===null||currency===null?"Doğrulanamadı":currency+": "+formatExactFinanceAmount(v)
const date=(v:string|null)=>v?new Intl.DateTimeFormat("tr-TR",{dateStyle:"short",timeStyle:"short"}).format(new Date(v)):"Belirtilmemiş"
export function PopitryOrderDetails({session,order,request,close}:Props){
 const [detail,setDetail]=useState<AdminOrderDetail|null>(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState("")
 const [contact,setContact]=useState<FulfillmentContact|null>(null)
 const [contactBusy,setContactBusy]=useState(false)
 const [contactError,setContactError]=useState("")
 const epoch=useRef(0),requestRef=useRef(request);requestRef.current=request
 const clearContact=()=>{epoch.current++;setContact(null);setContactBusy(false);setContactError("")}
 useEffect(()=>{
  let cancelled=false;clearContact();setDetail(null);setLoading(true);setError("")
  void requestRef.current(session,orderDetailPath(order),"GET").then(v=>{
   const checked=readOrderDetail(v,order);if(!cancelled)setDetail(checked)
  }).catch(()=>{if(!cancelled)setError("Sipariş ayrıntısı tam doğrulanamadı. Listeyi yenileyip yeniden dene.")}).finally(()=>{if(!cancelled)setLoading(false)})
  return ()=>{cancelled=true;epoch.current++}
 },[session,order.id,order.updatedAt,order.itemCount,order.shipmentCount])
 useEffect(()=>{const hidden=()=>{if(document.hidden)clearContact()};document.addEventListener("visibilitychange",hidden);return ()=>{document.removeEventListener("visibilitychange",hidden);epoch.current++}},[session])
 useEffect(()=>{if(!contact)return;const timer=window.setTimeout(clearContact,30_000);return ()=>window.clearTimeout(timer)},[contact])
 const showContact=async()=>{
  if(!detail?.canReadFulfillmentContact||contactBusy)return
  clearContact();const attempt=++epoch.current;setContactBusy(true)
  try{const v=await requestRef.current(session,orderContactPath(detail),"GET");const checked=readOrderContact(v,detail);if(epoch.current===attempt&&!document.hidden)setContact(checked)}
  catch{if(epoch.current===attempt)setContactError("Teslimat bilgisi doğrulanamadı; sipariş değişmiş, kapanmış veya yetkin yetersiz olabilir.")}
  finally{if(epoch.current===attempt)setContactBusy(false)}
 }
 return <Container className="flex flex-col gap-y-3">
  <div className="flex items-center justify-between gap-2"><Heading level="h2">Sipariş ayrıntısı: {order.orderNumber||order.id}</Heading><Button size="small" variant="secondary" onClick={()=>{clearContact();close()}}>Kapat</Button></div>
  {loading?<Skeleton className="h-24 w-full" />:null}
  {error?<Text size="small" className="text-ui-fg-error" role="alert">{error}</Text>:null}
  {!loading&&!error&&detail?<div className="flex flex-col gap-y-3">
   <div className="flex flex-wrap gap-2"><Badge color="grey">Sipariş: {detail.status}</Badge><Badge color="grey">Ödeme: {display(detail.paymentStatus)}</Badge><Badge color="grey">{money(detail.totalAmount,detail.currency)}</Badge></div>
   <Text size="small">Ara toplam: {money(detail.subtotal,detail.currency)} · Kargo: {money(detail.shippingCharge,detail.currency)}</Text>
   <Text size="small" weight="plus">Sipariş kalemleri ({detail.itemCount})</Text>
   {detail.items.map(i=><div key={i.id} className="rounded-md border p-2"><Text size="small" weight="plus">{display(i.name)} × {i.quantity}</Text><Text size="xsmall">SKU: {display(i.sku)} · Satıcı: {display(i.sellerId)} · Mağaza: {display(i.storeId)}</Text><Text size="xsmall">Birim: {money(i.unitPrice,detail.currency)} · Satır: {money(i.lineTotal,detail.currency)} · {display(i.fulfillmentStatus)}</Text></div>)}
   {!detail.items.length?<Text size="xsmall">Sipariş kalemi kaydı bulunmuyor.</Text>:null}
   <Text size="small" weight="plus">Kargo kayıtları ({detail.shipmentCount})</Text>
   {detail.shipments.map(s=><div key={s.id} className="rounded-md border p-2"><Text size="small">{display(s.carrier)} · {display(s.trackingNumber)} · {display(s.status)}</Text><Text size="xsmall">Kalem: {display(s.orderItemId)} · Kargoya verildi: {date(s.shippedAt)} · Teslim: {date(s.deliveredAt)}</Text></div>)}
   {!detail.shipments.length?<Text size="xsmall">Kargo kaydı yok.</Text>:null}
   {detail.canReadFulfillmentContact?<Button size="small" variant="secondary" disabled={contactBusy} isLoading={contactBusy} onClick={()=>void showContact()}>Tekil teslimat bilgisini göster (denetimli)</Button>:<Text size="xsmall" className="text-ui-fg-muted">Bu sipariş için teslimat iletişim bilgisi erişime uygun değil.</Text>}
  </div>:null}
  {contactError?<Text size="small" className="text-ui-fg-error" role="alert">{contactError}</Text>:null}
  {contact?<div role="region" aria-label="Denetimli teslimat bilgileri" className="flex flex-col gap-2 rounded-md border p-3">
   <div className="flex justify-between items-center"><Heading level="h3">Teslimat alıcısı</Heading><Button size="small" variant="secondary" onClick={clearContact}>Gizle</Button></div>
   <Text size="small" weight="plus">{contact.recipientName} · {contact.phone}</Text>
   <Text size="small">{contact.addressLine} · {contact.district||""} {contact.city} · {contact.postalCode||"Posta kodu belirtilmemiş"} · {contact.countryCode}</Text>
   <Text size="xsmall" className="text-ui-fg-muted">Bu görüntüleme denetim kaydına alındı; 30 saniye sonra, sekme gizlendiğinde veya kayıt değiştiğinde ekrandan kaldırılır. Yalnızca teslimat amacıyla kullan.</Text>
  </div>:null}
 </Container>
}
