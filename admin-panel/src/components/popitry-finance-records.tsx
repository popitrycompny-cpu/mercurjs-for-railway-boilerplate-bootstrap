import { Badge, Button, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"
import { formatExactFinanceAmount } from "../lib/popitry-finance-summary"
import { FINANCE_PAGE_SIZE, financePagePath, mayReadBankDetail, payoutBankDetailPath, readBankDetail, readFinancePage, readPayoutReview, readPayoutDecision } from "../lib/popitry-finance-records"
import type { BankDetail, FinancePage, FinanceRecordKind, PayoutRecord, PayoutReview } from "../lib/popitry-finance-records"

type Props={session:string;request:(session:string,path:string,method:"GET"|"PATCH",body?:unknown)=>Promise<unknown>}
const display=(value:string|null)=>value===null||value===""?"Belirtilmemiş":value
const money=(value:string|null,currency:string|null)=>value===null||currency===null?"Doğrulanamadı":currency+": "+formatExactFinanceAmount(value)
const date=(value:string|null)=>value===null?"Belirtilmemiş":new Intl.DateTimeFormat("tr-TR",{dateStyle:"short",timeStyle:"short"}).format(new Date(value))
export function PopitryFinanceRecords({session,request}:Props){
  const [kind,setKind]=useState<FinanceRecordKind>("finance")
  const [search,setSearch]=useState("")
  const [status,setStatus]=useState("")
  const [applied,setApplied]=useState({search:"",status:"",page:1,refresh:0})
  const [result,setResult]=useState<FinancePage|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [detail,setDetail]=useState<BankDetail|null>(null)
  const [detailBusy,setDetailBusy]=useState("")
  const [detailError,setDetailError]=useState("")
  const [review,setReview]=useState<PayoutReview|null>(null)
  const [reviewNote,setReviewNote]=useState("")
  const [reviewBusy,setReviewBusy]=useState(false)
  const [reviewMessage,setReviewMessage]=useState("")
  const reviewEpoch=useRef(0)
  const clearReview=()=>{reviewEpoch.current++;setReview(null);setReviewNote("");setReviewBusy(false)}
  const detailEpoch=useRef(0)
  const pageEpoch=useRef(0)
  const requestRef=useRef(request)
  requestRef.current=request
  const clearDetail=()=>{
    detailEpoch.current++
    setDetail(null)
    setDetailBusy("")
    setDetailError("")
  }
  // No persisted browser storage or React Query cache for bank identifiers.
  useEffect(()=>{
    let cancelled=false
    const generation=++pageEpoch.current
    clearDetail();clearReview()
    setResult(null);setLoading(true);setError("")
    const run=async()=>{
      try{
        const path=financePagePath(kind,applied.page,applied.search,applied.status)
        const response=await requestRef.current(session,path,"GET")
        const verified=readFinancePage(response,kind,applied.page)
        if(!cancelled&&generation===pageEpoch.current)setResult(verified)
      }catch{
        if(!cancelled&&generation===pageEpoch.current)setError("Finans kayıtları doğrulanamadı. Yetkini veya bağlantıyı kontrol edip yeniden dene.")
      }finally{if(!cancelled&&generation===pageEpoch.current)setLoading(false)}
    }
    void run()
    return ()=>{cancelled=true;detailEpoch.current++}
  },[session,kind,applied])
  useEffect(()=>{
    const onHidden=()=>{if(document.hidden)clearDetail()}
    document.addEventListener("visibilitychange",onHidden)
    return ()=>{document.removeEventListener("visibilitychange",onHidden);detailEpoch.current++}
  },[session])
  useEffect(()=>{
    if(!detail)return
    const timer=window.setTimeout(clearDetail,30_000)
    return ()=>window.clearTimeout(timer)
  },[detail])
  const showBankDetail=async(row:PayoutRecord)=>{
    if(!mayReadBankDetail(row)||detailBusy||loading||!result)return
    clearDetail()
    const attempt=++detailEpoch.current
    setDetailBusy(row.id)
    try{
      const response=await requestRef.current(session,payoutBankDetailPath(row),"GET")
      const verified=readBankDetail(response,row)
      if(attempt===detailEpoch.current&&!document.hidden)setDetail(verified)
    }catch{
      if(attempt===detailEpoch.current)setDetailError("Banka bilgisi doğrulanamadı. Kayıt değişmiş veya yetki süresi dolmuş olabilir; önce listeyi yenile.")
    }finally{if(attempt===detailEpoch.current)setDetailBusy("")}
  }
  const showPayoutReview=async(row:PayoutRecord)=>{
    if(row.status!=="pending"||reviewBusy||loading)return
    clearReview();setReviewMessage("");const attempt=++reviewEpoch.current;setReviewBusy(true)
    try{const v=await requestRef.current(session,"/api/payouts/"+encodeURIComponent(row.id)+"/review-state","GET")
      if(attempt===reviewEpoch.current)setReview(readPayoutReview(v,row))
    }catch{if(attempt===reviewEpoch.current)setReviewMessage("Ödeme talebi inceleme kaydı doğrulanamadı.")}
    finally{if(attempt===reviewEpoch.current)setReviewBusy(false)}
  }
  const decidePayout=async(status:"approved"|"rejected")=>{
    if(!review||reviewBusy||!reviewNote.trim()||status==="approved"&&!review.canApprove||status==="rejected"&&!review.canReject)return
    if(!window.confirm(status==="approved"?"Hakediş kanıtına göre talebi onaylıyor musunuz? Bu işlem banka transferi yapmaz.":"Talebi reddetmeyi onaylıyor musunuz?"))return
    const attempt=++reviewEpoch.current;setReviewBusy(true);setReviewMessage("")
    try{const v=await requestRef.current(session,"/api/payouts/"+encodeURIComponent(review.id),"PATCH",{status,expectedStatus:review.status,expectedRevision:review.revision,amount:review.amount,currency:review.currency,adminNote:reviewNote.trim()})
      readPayoutDecision(v,review,status)
      if(attempt===reviewEpoch.current){setReviewMessage("Talep kararı doğrulandı. Banka transferi yapılmadı.");clearReview();setApplied(prev=>({...prev,refresh:prev.refresh+1}))}
    }catch{if(attempt===reviewEpoch.current)setReviewMessage("Talep kararı doğrulanamadı; kaydı yenileyin.")}
    finally{if(attempt===reviewEpoch.current)setReviewBusy(false)}
  }
  const changeKind=(value:FinanceRecordKind)=>{
    if(value===kind)return
    pageEpoch.current++;clearDetail();setResult(null);setLoading(true);setSearch("");setStatus("");setKind(value)
    setApplied(prev=>({search:"",status:"",page:1,refresh:prev.refresh+1}))
  }
  const movePage=(page:number)=>{
    pageEpoch.current++;clearDetail();setResult(null);setLoading(true)
    setApplied(prev=>({...prev,page}))
  }
  return <Container className="flex flex-col gap-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><Heading level="h2">Finans kayıtları ve satıcı ödeme talepleri</Heading><Text size="xsmall" className="text-ui-fg-subtle">Gerçek veritabanı kayıtları; bu ekran banka transferi veya iade gerçekleştirmez.</Text></div>
      <div className="flex gap-2">
        <Button size="small" variant={kind==="finance"?"primary":"secondary"} onClick={()=>changeKind("finance")}>Finans</Button>
        <Button size="small" variant={kind==="payouts"?"primary":"secondary"} onClick={()=>changeKind("payouts")}>Satıcı ödeme talepleri</Button>
      </div>
    </div>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{
      e.preventDefault();pageEpoch.current++;clearDetail();setResult(null);setLoading(true)
      setApplied(prev=>({search:search.trim(),status:status.trim(),page:1,refresh:prev.refresh+1}))
    }}>
      <label className="flex flex-col gap-1"><Text size="xsmall">Kayıt, satıcı veya {kind==="finance"?"sipariş":"mağaza"} kimliği</Text>
        <input className="rounded-md border bg-ui-bg-field px-2 py-2 text-sm" type="search" value={search} maxLength={120} onChange={e=>setSearch(e.target.value)} placeholder="Kayıt ara" />
      </label>
      <label className="flex flex-col gap-1"><Text size="xsmall">Kayıt durumu</Text>
        <input className="rounded-md border bg-ui-bg-field px-2 py-2 text-sm" value={status} maxLength={40} onChange={e=>setStatus(e.target.value)} placeholder="Örn. pending" />
      </label>
      <Button type="submit" size="small" variant="secondary">Ara</Button>
      <Button type="button" size="small" variant="secondary" onClick={()=>{pageEpoch.current++;clearDetail();setResult(null);setLoading(true);setApplied(prev=>({...prev,refresh:prev.refresh+1}))}} isLoading={loading}>Yenile</Button>
    </form>
    {error?<Text size="small" className="text-ui-fg-error" role="alert">{error}</Text>:null}
    {loading?<Skeleton className="h-24 w-full" />:null}
    {!loading&&!error&&result?<div className="flex flex-col gap-y-3">
      <div className="flex items-center gap-2"><Badge color="grey">{result.total.toLocaleString("tr-TR")} doğrulanmış kayıt</Badge><Text size="xsmall" className="text-ui-fg-subtle">Sayfa {result.page} / {result.totalPages}</Text></div>
      {result.data.length===0?<Text size="small" className="text-ui-fg-subtle">{result.total===0?"Bu filtreyle eşleşen kayıt yok.":"Bu sayfada kayıt kalmamış; önceki sayfaya dön."}</Text>:null}
      {result.data.map(row=><div key={row.id} className="flex flex-col gap-2 rounded-md border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><Text size="small" weight="plus">{row.kind==="finance"?display(row.recordType):"Satıcı ödeme talebi"}</Text><Badge color="grey">{display(row.status)}</Badge></div>
        <Text size="small">{money(row.amount,row.currency)}</Text>
        <Text size="xsmall" className="text-ui-fg-muted">Kayıt: {row.id} · Satıcı: {display(row.sellerId)} · {date(row.createdAt)}</Text>
        {row.kind==="finance"?<><Text size="xsmall">Sipariş: {display(row.orderId)}</Text><Text size="xsmall">Kayıtlı komisyon: {money(row.commissionAmount,row.currency)} · Kayıtlı satıcı neti: {money(row.netAmount,row.currency)}</Text></>:
          <><Text size="xsmall">Mağaza: {display(row.storeId)} · İşlem zamanı: {date(row.processedAt)}</Text>
            <div className="flex flex-wrap items-center gap-2"><Badge color="grey">Banka bilgisi: {row.hasBankDetails?"kayıtlı":"yok"}</Badge><Badge color="grey">Transfer referansı: {row.hasTransactionReference?"kayıtlı":"yok"}</Badge>
              {row.status==="pending"?<Button size="small" variant="secondary" disabled={reviewBusy} onClick={()=>void showPayoutReview(row)}>Talebi incele</Button>:null}
              {mayReadBankDetail(row)?<Button size="small" variant="secondary" disabled={Boolean(detailBusy)} isLoading={detailBusy===row.id} onClick={()=>void showBankDetail(row)}>Banka bilgisini göster (denetimli)</Button>:null}
            </div></>}
      </div>)}
      <div className="flex justify-between gap-2">
        <Button size="small" variant="secondary" disabled={result.page<=1} onClick={()=>movePage(result.page-1)}>Önceki</Button>
        <Button size="small" variant="secondary" disabled={result.page>=result.totalPages||result.page>=100000} onClick={()=>movePage(result.page+1)}>Sonraki</Button>
      </div>
    </div>:null}
    {reviewMessage?<Text size="small" role="status">{reviewMessage}</Text>:null}
    {review?<div className="flex flex-col gap-2 rounded-md border p-3">
      <Text size="small" weight="plus">Ödeme talebi incelemesi · {review.id} · {money(review.amount,review.currency)}</Text>
      <Text size="xsmall">{review.eligibleRequest?"Kanıta bağlı talep":"Eski veya doğrulanamayan talep; mutabakat gerekli."} · Bu ekran banka transferi yapmaz.</Text>
      {(review.canApprove||review.canReject)?<><textarea rows={2} maxLength={1200} value={reviewNote} onChange={e=>setReviewNote(e.target.value)} placeholder="İnceleme notu (zorunlu)" className="rounded-md border bg-ui-bg-field p-2"/>
      <div className="flex gap-2">{review.canApprove?<Button size="small" disabled={reviewBusy||!reviewNote.trim()} onClick={()=>void decidePayout("approved")}>Onayla (transfer değil)</Button>:null}{review.canReject?<Button size="small" variant="danger" disabled={reviewBusy||!reviewNote.trim()} onClick={()=>void decidePayout("rejected")}>Reddet</Button>:null}</div></>:null}
      <Button size="small" variant="secondary" onClick={clearReview}>Kapat</Button>
    </div>:null}
    {detailError?<Text size="small" className="text-ui-fg-error" role="alert">{detailError}</Text>:null}
    {detail?<div role="region" aria-label="Denetimli banka bilgisi" className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between"><Heading level="h3">Tekil banka bilgisi</Heading><Button size="small" variant="secondary" onClick={clearDetail}>Gizle</Button></div>
      <Text size="xsmall">Kayıt {detail.id} · {detail.status} · {money(detail.amount,detail.currency)}</Text>
      <Text size="small" weight="plus">{detail.iban}</Text>
      <Text size="xsmall" className="text-ui-fg-muted">Bu görüntüleme denetim kaydına alındı. 30 saniye sonra, sayfa değiştiğinde veya sekme gizlendiğinde bilgi kaldırılır. Bu işlem transfer yapmaz; banka hesabının geçerliliğini ayrıca doğrula.</Text>
    </div>:null}
    <Text size="xsmall" className="text-ui-fg-muted">Sayfa başına {FINANCE_PAGE_SIZE} kayıt; toplam filtreye göre veritabanından hesaplanır. Tutarı veya para birimi eksik olan kayıtlar doğrulanamadı olarak görünür.</Text>
  </Container>
}
