import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { MERCURY_LIVENESS_SCOPE, mercuryHealthUrl, readMercuryHealth, validateMercuryLiveness } from "../src/lib/mercury-health.ts"
import { talkJsAppId } from "../src/lib/talkjs-configuration.ts"
import { saveSiteSettings, saveThemeSettings, readPublicSiteSettings, formatSaveVerification, verifySiteSettings } from "../src/lib/popitry-settings-save.ts"

test("Pages health uses the existing same-origin API proxy even when the build points to Render", async () => {
  const pages = "https://popitry-mercur-admin.pages.dev"
  assert.equal(mercuryHealthUrl(pages, "https://popitry-mercur-api.onrender.com"), pages + "/api/health")
  assert.equal(mercuryHealthUrl("https://backend.example.test", "/"), "https://backend.example.test/health")
  const payload = await readMercuryHealth(pages, "https://popitry-mercur-api.onrender.com", undefined, async (url, init) => {
    assert.equal(url, pages + "/api/health")
    assert.equal(init.method, "GET")
    return Response.json({ status: "ok", service: "popitry-mercur-api", timestamp: new Date().toISOString() })
  })
  assert.equal(payload.status, "ok")
})

test("health cannot report success for HTML, non-ok JSON or HTTP 503", async () => {
  for (const response of [new Response("<html>SPA</html>"), Response.json({status:"down"}), new Response("down", {status:503})]) {
    await assert.rejects(readMercuryHealth("https://popitry-mercur-admin.pages.dev", "/", undefined, async () => response))
  }
})

test("TalkJS configuration distinguishes wrong route, unavailable provider and configured ID", () => {
  assert.throws(() => talkJsAppId("<html>SPA</html>"))
  assert.throws(() => talkJsAppId({ message: "Unauthorized" }))
  assert.throws(() => talkJsAppId({app_id:"https://example.test"}))
  assert.equal(talkJsAppId({}), null)
  assert.equal(talkJsAppId({app_id:""}), null)
  assert.equal(talkJsAppId({app_id:"EXISTING_APP_ID"}), "EXISTING_APP_ID")
})

async function isolatedSettings(t) {
  const folder = await mkdtemp(join(tmpdir(), "popitry-settings-contract-"))
  t.after(() => rm(folder,{recursive:true,force:true}))
  const file = join(folder, "isolated.json")
  await writeFile(file, JSON.stringify({
    siteName: "Popitry",
    homeHeader: {brandName:"Old",showFavorites:true,unknownExistingField:"preserve"},
    theme:{primaryColor:"#000000",cardRadius:1,buttonRadius:2},
    design:{general:{borderRadius:16},buttons:{radius:16}},
    flutterCanvas:{draft:"private draft"},
  }))
  const calls=[]
  const request = async(path, method="GET", payload={})=>{
    calls.push([method,path])
    const data=JSON.parse(await readFile(file,"utf8"))
    if(path==="/api/settings" && method==="PUT"){
      const next={...data,...payload,homeHeader:{...data.homeHeader,...payload.homeHeader}}
      await writeFile(file, JSON.stringify(next))
      return {success:true,settings:next}
    }
    if(path==="/api/settings") return {success:true,settings:data}
    if(path==="/api/ui/theme" && method==="PUT"){
      const {buttonRadius,cardRadius,darkMode,...theme}=payload
      const next={...data,theme:{...data.theme,...theme,darkModeEnabled:darkMode},
        design:{general:{...data.design.general,borderRadius:cardRadius},buttons:{...data.design.buttons,radius:buttonRadius}}}
      await writeFile(file,JSON.stringify(next))
      return payload
    }
    if(path==="/api/ui/theme") return {
      primaryColor:data.theme.primaryColor,secondaryColor:data.theme.secondaryColor,accentColor:data.theme.accentColor,fontFamily:data.theme.fontFamily,darkMode:data.theme.darkModeEnabled,
      cardRadius:data.design.general.borderRadius,buttonRadius:data.design.buttons.radius
    }
    throw new Error("unexpected API call")
  }
  // Simulate a separate browser/request reading the persisted file from disk.
  // Only public fields normally delivered by the Commerce public settings endpoint are returned.
  const publicRead = async()=>{
    calls.push(["GET","commerce:/api/settings/public"])
    const value=JSON.parse(await readFile(file,"utf8"))
    const {flutterCanvas,...publicSettings}=value
    return {...publicSettings,flutterCanvas:{published:flutterCanvas.published||""},
      maintenanceMode:value.maintenanceMode===true||value.appKillSwitch===true}
  }
  return {request,publicRead,file,calls}
}

test("actual save client persists widget order/visibility and header in isolated state then reads both APIs; unrelated fields survive",async t=>{
  const db=await isolatedSettings(t)
  const fields={siteName:"Saved store",homeHeader:{brandName:"Saved brand",showFavorites:false,webWidgetOrder:["rail","cart"],webAnnouncementText:"Saved"}}
  const result=await saveSiteSettings(db.request,db.publicRead,fields)
  assert.equal(result.adminReadback,true)
  assert.equal(result.publicReadback,true)
  assert.deepEqual(db.calls[0],["PUT","/api/settings"])
  assert.ok(db.calls.some(c=>c[0]==="GET"&&c[1]==="/api/settings"))
  assert.ok(db.calls.some(c=>c[1]==="commerce:/api/settings/public"))
  const saved=await db.publicRead()
  assert.deepEqual(saved.homeHeader.webWidgetOrder,["rail","cart"])
  assert.equal(saved.homeHeader.showFavorites,false)
  assert.equal(saved.homeHeader.unknownExistingField,"preserve")
  assert.equal(saved.flutterCanvas.draft,undefined)
  assert.equal(JSON.parse(await readFile(db.file,"utf8")).flutterCanvas.draft,"private draft")
})

test("theme save follows actual backend design radius mapping rather than stale theme radii",async t=>{
  const db=await isolatedSettings(t)
  const payload={primaryColor:"#112233",secondaryColor:"#224466",accentColor:"#abcdef",fontFamily:"Inter",buttonRadius:14,cardRadius:24,darkMode:true}
  const result=await saveThemeSettings(db.request,db.publicRead,payload)
  assert.equal(result.adminReadback,true)
  assert.equal(result.publicReadback,true)
  const saved=await db.publicRead()
  assert.equal(saved.design.general.borderRadius,24)
  assert.equal(saved.theme.cardRadius,1)
  assert.equal(saved.theme.darkModeEnabled,true)
})

test("a successful write cannot be reported as publicly verified when customer readback is stale or fails", async t => {
  const db=await isolatedSettings(t)
  const result=await saveSiteSettings(db.request,async()=>({homeHeader:{showFavorites:true}}),{homeHeader:{showFavorites:false}})
  assert.equal(result.adminReadback,true)
  assert.equal(result.publicReadback,false)
  assert.match(formatSaveVerification(result),/tam doğrulanamadı/)
  const failed=await saveSiteSettings(db.request,async()=>{throw new Error("network")},{homeHeader:{showFavorites:false}})
  assert.equal(failed.publicReadback,false)
  assert.equal(failed.adminReadback,true)
  const rejectedWrite=async()=>({success:false,message:"Kaydedilemedi"})
  await assert.rejects(saveSiteSettings(rejectedWrite,db.publicRead,{homeHeader:{showFavorites:false}}),/Kaydedilemedi/)
})

test("public settings client rejects invalid/unsuccessful responses and never sends admin token", async () => {
  const url="https://isolated.example.test/api/settings/public"
  const data=await readPublicSiteSettings(url,async(received,init)=>{
    assert.equal(received,url)
    assert.equal(init.method,"GET")
    assert.equal(init.headers.authorization,undefined)
    return Response.json({success:true,data:{homeHeader:{brandName:"fixture"}}})
  })
  assert.equal(data.homeHeader.brandName,"fixture")
  await assert.rejects(readPublicSiteSettings(url,async()=>Response.json({success:false,data:{}})))
})

test("layout-only publish verifies hero/catalog visibility and preserves unrelated site settings", async t => {
  const db = await isolatedSettings(t)
  const payload = {homeHeader:{webWidgetOrder:["rail","cart"],showHero:false,showFeaturedProducts:false}}
  const verified = await saveSiteSettings(db.request, db.publicRead, payload)
  assert.equal(verified.adminReadback,true)
  assert.equal(verified.publicReadback,true)
  const saved=await db.publicRead()
  assert.equal(saved.siteName,"Popitry")
  assert.equal(saved.homeHeader.brandName,"Old")
  assert.equal(saved.homeHeader.showHero,false)
  assert.equal(saved.homeHeader.showFeaturedProducts,false)
  const stale = await saveSiteSettings(db.request, async()=>({homeHeader:{webWidgetOrder:["rail","cart"],showHero:true,showFeaturedProducts:false}}),payload)
  assert.equal(stale.publicReadback,false)
  assert.ok(stale.mismatches.includes("homeHeader.showHero"))
})

test("category and recent visibility must match administered and public readback", async t => {
  const db = await isolatedSettings(t)
  const payload = { homeHeader: { webWidgetOrder: [], showCategories: false, showRecentProducts: false } }
  const result = await saveSiteSettings(db.request, db.publicRead, payload)
  assert.equal(result.adminReadback,true)
  assert.equal(result.publicReadback,true)
  const stale=await saveSiteSettings(db.request,async()=>({...await db.publicRead(),homeHeader:{webWidgetOrder:[],showCategories:true,showRecentProducts:false}}),payload)
  assert.equal(stale.publicReadback,false)
  assert.ok(stale.mismatches.includes('homeHeader.showCategories'))
})

test("hero product selections persist by real ID and stale customer readback is not reported verified", async t => {
  const db = await isolatedSettings(t)
  const payload = { homeHeader: {heroProductId:'prod-a',heroSideProductId:'prod-b'} }
  const result = await saveSiteSettings(db.request, db.publicRead, payload)
  assert.equal(result.adminReadback,true)
  assert.equal(result.publicReadback,true)
  const stale=await saveSiteSettings(db.request,async()=>({...await db.publicRead(),homeHeader:{heroProductId:'prod-c',heroSideProductId:'prod-b'}}),payload)
  assert.equal(stale.publicReadback,false)
  assert.ok(stale.mismatches.includes('homeHeader.heroProductId'))
})

test("ordered merchandising values require matching admin and customer readback; reset is explicit", async t => {
  const db=await isolatedSettings(t)
  const payload={homeHeader:{featuredProductIds:["p2","p1"],homeCategoryIds:["c2","c1"]}}
  const verified=await saveSiteSettings(db.request,db.publicRead,payload)
  assert.equal(verified.adminReadback,true)
  assert.equal(verified.publicReadback,true)
  const saved=await db.publicRead()
  assert.equal(saved.homeHeader.brandName,"Old")
  assert.equal(saved.homeHeader.unknownExistingField,"preserve")
  const stale=await saveSiteSettings(db.request,async()=>({...saved,homeHeader:{...saved.homeHeader,featuredProductIds:["p1","p2"]}}),payload)
  assert.equal(stale.publicReadback,false)
  assert.ok(stale.mismatches.includes("homeHeader.featuredProductIds"))
  const reset=await saveSiteSettings(db.request,db.publicRead,{homeHeader:{featuredProductIds:[],homeCategoryIds:[]}})
  assert.equal(reset.adminReadback,true)
  assert.equal(reset.publicReadback,true)
})

test("splash values require individual public and admin persistence checks without comparing unrelated slides", async t => {
  const db = await isolatedSettings(t)
  const splashScreen = { enabled: true, title: "Saved splash", badge: "", subtitle: "Welcome", image: "", backgroundColor: "#101010", gradientColor: "#202020", accentColor: "#303030", durationSeconds: 4 }
  const payload = { splashScreen, appIconUrl: "https://isolated.test/icon.png" }
  const success = await saveSiteSettings(db.request, async () => {
    const saved = await db.publicRead()
    return {...saved, splashScreen:{...saved.splashScreen, slides:[]}}
  }, payload)
  assert.equal(success.adminReadback,true)
  assert.equal(success.publicReadback,true)
  assert.match(formatSaveVerification(success),/arayüzde/i)
  const stale = await saveSiteSettings(db.request, async()=>({
    ...await db.publicRead(), splashScreen:{...splashScreen, durationSeconds: 3}
  }), payload)
  assert.equal(stale.publicReadback,false)
  assert.ok(stale.mismatches.includes("splashScreen.durationSeconds"))
  const missingAdmin = async (path,method,body) => method === "PUT" ? db.request(path,method,body) : {success:true,settings:{...await db.publicRead(),splashScreen:undefined}}
  const missing = await saveSiteSettings(missingAdmin,db.publicRead,payload)
  assert.equal(missing.adminReadback,false)
  assert.ok(missing.mismatches.includes("splashScreen.enabled"))
})

test("kill switch verifies public effective maintenance even when sent alone", async t => {
  const db=await isolatedSettings(t)
  const result=await saveSiteSettings(db.request,async()=>({...await db.publicRead(),maintenanceMode:false}),{appKillSwitch:true})
  assert.equal(result.publicReadback,false)
  assert.ok(result.mismatches.includes("maintenanceMode"))
})

test("banner creation proof uses returned ID and exact public fields, never title alone", async () => {
  const { verifyPublicBanner } = await import("../src/lib/popitry-settings-save.ts")
  const submitted = {title:"New banner",image_url:"https://isolated.test/new.png",target_url:"/deals",placement:"home"}
  const row = {id:"banner-new",title:submitted.title,imageUrl:submitted.image_url,linkUrl:submitted.target_url,type:"home"}
  assert.equal(await verifyPublicBanner({success:true,data:{id:"banner-new"}}, submitted, async()=>[row]),true)
  assert.equal(await verifyPublicBanner({success:true},submitted,async()=>[row]),false)
  assert.equal(await verifyPublicBanner({success:true,data:{id:"banner-new"}},submitted,async()=>[{...row,id:"old"}]),false)
  assert.equal(await verifyPublicBanner({success:true,data:{id:"banner-new"}},submitted,async()=>[{...row,linkUrl:"/wrong"}]),false)
  assert.equal(await verifyPublicBanner({success:true,data:{id:"banner-new"}},submitted,async()=>{throw new Error("offline")}),false)
})

test("explicit theme failure is not treated as a successful save even if current readback matches", async () => {
  await assert.rejects(saveThemeSettings(async()=>({success:false,message:"Theme failed"}),async()=>({theme:{primaryColor:"#112233"}}),{primaryColor:"#112233"}),/Theme failed/)
})

test("CMS hero media explicit opt-in and opt-out both require matching admin/public settings", async t => {
  const db = await isolatedSettings(t)
  for (const enabled of [true,false]) {
    const payload = {homeHeader:{useCmsHeroImageLink:enabled}}
    const verified=await saveSiteSettings(db.request,db.publicRead,payload)
    assert.equal(verified.adminReadback,true)
    assert.equal(verified.publicReadback,true)
    assert.equal((await db.publicRead()).homeHeader.useCmsHeroImageLink,enabled)
    assert.equal((await db.publicRead()).homeHeader.unknownExistingField,"preserve")
    const stale=await saveSiteSettings(db.request,async()=>({homeHeader:{useCmsHeroImageLink:!enabled}}),payload)
    assert.equal(stale.publicReadback,false)
    assert.ok(stale.mismatches.includes("homeHeader.useCmsHeroImageLink"))
  }
})

test("logistics verification compares persisted tax and shipping arrays, independent of JSONB key order", async t => {
  const db = await isolatedSettings(t)
  const commerce = {
    taxProfiles: [{countryCode:"TR", rules:[{code:"standard", rate:10}, {code:"other", rate:20}]}],
    shippingZones: [{countries:["TR"], methods:[{code:"standard", price:100, freeShippingThreshold:400}]}]
  }
  const reordered = {
    shippingZones:[{methods:[{freeShippingThreshold:400,price:100,code:"standard"}],countries:["TR"]}],
    taxProfiles:[{rules:[{rate:10,code:"standard"},{rate:20,code:"other"}],countryCode:"TR"}]
  }
  const saved = await saveSiteSettings(db.request, async()=>({commerce:reordered}), {commerce})
  assert.equal(saved.adminReadback,true)
  assert.equal(saved.publicReadback,true)
  const wrong = await saveSiteSettings(db.request, async()=>({commerce:{
    ...reordered,
    taxProfiles:[{...reordered.taxProfiles[0],rules:[...reordered.taxProfiles[0].rules].reverse()}],
    shippingZones:[{...reordered.shippingZones[0],methods:[{code:"standard",price:200,freeShippingThreshold:400}]}]
  }}), {commerce})
  assert.equal(wrong.publicReadback,false)
  assert.ok(wrong.mismatches.includes("commerce.taxProfiles"))
  assert.ok(wrong.mismatches.includes("commerce.shippingZones"))
})

test("COD persisted enabled and max total require independent admin/public verification, including false and zero", async t => {
  const db=await isolatedSettings(t)
  const commerce={paymentMethods:{cash_on_delivery:{enabled:false,maxOrderTotal:0}}}
  const result=await saveSiteSettings(db.request, async()=>({commerce:{paymentMethods:{cash_on_delivery:{maxOrderTotal:0,enabled:false,provider:"cod"}}}}), {commerce})
  assert.equal(result.adminReadback,true)
  assert.equal(result.publicReadback,true)
  const mismatch=await saveSiteSettings(db.request, async()=>({commerce:{paymentMethods:{cash_on_delivery:{maxOrderTotal:500,enabled:true}}}}), {commerce})
  assert.equal(mismatch.publicReadback,false)
  assert.deepEqual(mismatch.mismatches,["commerce.paymentMethods.cash_on_delivery.enabled","commerce.paymentMethods.cash_on_delivery.maxOrderTotal"])
  const missingAdmin=async(path,method,body)=>method==="PUT"?db.request(path,method,body):{success:true,settings:{}}
  const missing=await saveSiteSettings(missingAdmin,db.publicRead,{commerce})
  assert.equal(missing.adminReadback,false)
  assert.equal(missing.publicReadback,true)
  assert.match(formatSaveVerification(missing),/tam doğrulanamadı/)
})

test("process liveness rejects wrong upstream, malformed or stale/future timestamps; not durability",()=>{
  const now=Date.parse("2026-12-28T13:00:00Z")
  const valid={status:"ok",service:"popitry-mercur-api",timestamp:new Date(now).toISOString(),arbitrary:"not returned"}
  assert.deepEqual(validateMercuryLiveness(valid,now),{status:"ok",service:"popitry-mercur-api",timestamp:valid.timestamp})
  for(const value of [{...valid,service:"wrong-service"},{...valid,timestamp:"invalid"},{...valid,timestamp:new Date(now-180_001).toISOString()},{...valid,timestamp:new Date(now+60_001).toISOString()}]) assert.throws(()=>validateMercuryLiveness(value,now))
  assert.match(MERCURY_LIVENESS_SCOPE,/kalıcı kuyruk, kilit ve teslimat doğrulanmadı/)
})

test("recheck a submitted layout without another write; distinguish stale customer data", async ()=>{
 const calls=[]
 const payload={homeHeader:{showHero:false,webWidgetOrder:["rail"]}}
 const admin=async(path,method="GET")=>{calls.push([path,method]);assert.equal(method,"GET");return {success:true,settings:payload}}
 assert.equal(typeof verifySiteSettings,"function")
 const stale=await verifySiteSettings(admin,async()=>({homeHeader:{showHero:true,webWidgetOrder:["rail"]}}),payload)
 assert.equal(stale.adminReadback,true);assert.equal(stale.publicReadback,false)
 assert.deepEqual(calls,[["/api/settings","GET"]])
 assert.match(formatSaveVerification(stale,"read"),/Yönetim kaydı: doğrulandı/)
 assert.match(formatSaveVerification(stale,"read"),/Müşteri API: doğrulanamadı/)
 assert.doesNotMatch(formatSaveVerification(stale,"read"),/isteği kabul edildi/)
 const success=await verifySiteSettings(admin,async()=>payload,payload)
 assert.equal(success.publicReadback,true)
 assert.match(formatSaveVerification(success,"read"),/Yeni kayıt yapılmadı/)
})
test("unrecognized or empty verification fields cannot silently report success", async()=>{
 for(const payload of [{},{homeHeader:{futureUnknownFeature:true}}]){
  const result=await saveSiteSettings(async(path,method)=>method==="PUT"?{success:true}:{success:true,settings:{}},async()=>({}),payload)
  assert.equal(result.adminReadback,false);assert.equal(result.publicReadback,false)
 }
})
test("public settings read rejects arrays instead of returning a false source",async()=>{
 await assert.rejects(readPublicSiteSettings("https://fixture.test",async()=>Response.json({success:true,data:[]})),/okunamadı/)
})

test("web-only poster preference is optional and must read back as the same strict boolean in both APIs", async t => {
  const db=await isolatedSettings(t)
  const original={enabled:true,image:"https://isolated.test/poster.png",durationSeconds:4}
  const omitted=await saveSiteSettings(db.request, db.publicRead,{splashScreen:original})
  assert.equal(omitted.adminReadback,true);assert.equal(omitted.publicReadback,true)
  assert.equal(Object.hasOwn((await db.publicRead()).splashScreen,"showOnWeb"),false,"omitted compatibility default is not materialized")
  for(const showOnWeb of [false,true]){
    const payload={splashScreen:{...original,showOnWeb}}
    const verified=await saveSiteSettings(db.request,db.publicRead,payload)
    assert.equal(verified.adminReadback,true);assert.equal(verified.publicReadback,true)
    assert.equal((await db.publicRead()).splashScreen.showOnWeb,showOnWeb)
    assert.equal((await db.publicRead()).splashScreen.enabled,true,"web choice never changes shared native flag")
    const stale=await saveSiteSettings(db.request,async()=>({...await db.publicRead(),splashScreen:{...original}}),payload)
    assert.equal(stale.publicReadback,false);assert.ok(stale.mismatches.includes("splashScreen.showOnWeb"))
    const oldAdmin=async(path,method,body)=>method==="PUT"?db.request(path,method,body):{success:true,settings:{...await db.publicRead(),splashScreen:{...original}}}
    const missing=await saveSiteSettings(oldAdmin,db.publicRead,payload)
    assert.equal(missing.adminReadback,false);assert.ok(missing.mismatches.includes("splashScreen.showOnWeb"))
  }
  for(const showOnWeb of [null,"false",0,{},[]]){
    const before=db.calls.length
    await assert.rejects(saveSiteSettings(db.request,db.publicRead,{splashScreen:{showOnWeb}}),/true\/false/)
    assert.equal(db.calls.length,before,"malformed explicit preference was not submitted")
  }
})
