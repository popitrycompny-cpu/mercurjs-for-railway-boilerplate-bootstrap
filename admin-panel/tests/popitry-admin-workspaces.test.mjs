import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {readSiteControlSnapshot,siteControlReconcile,planSiteControlSave} from "../src/lib/popitry-site-control-draft.ts"
import {POPITRY_WORKSPACES,POPITRY_TASKS,popitryTaskForHash,popitryWorkspaceForHash} from "../src/lib/popitry-admin-workspaces.ts"

const source = readFileSync(new URL("../src/routes/popitry/popitry.tsx",import.meta.url),"utf8")
const layout = readFileSync(new URL("../src/components/layout/main-layout/main-layout.tsx",import.meta.url),"utf8")
const shell = readFileSync(new URL("../src/components/layout/shell/shell.tsx",import.meta.url),"utf8")
test("each existing direct link reaches its new simple workspace",()=>{
 const expected={"#overview":"overview","#site-settings":"site","#web-widget-editor":"site","#products":"catalog","#orders":"orders","#sellers":"catalog","#marketing":"catalog","#finance":"orders","#ai":"system","#apps":"system","#develop":"develop"}
 for (const [hash,id] of Object.entries(expected)) assert.equal(popitryWorkspaceForHash(hash),id)
 for (const hash of ["","#__proto__","#unknown","#constructor","#https://outside.invalid"]) assert.equal(popitryWorkspaceForHash(hash),"overview")
 assert.equal(new Set(POPITRY_WORKSPACES.map(p=>p.id)).size,6)
})
test("each workspace remains mounted with one visible pane and responsive navigation",()=>{
 assert.match(source,/hidden=\{id !== active\}/)
 assert.match(source,/id === active \? "flex min-w-0 flex-col gap-y-4" : "hidden"/)
 assert.doesNotMatch(source,/aria-label="Popitry çalışma alanları"/)
 assert.match(layout,/aria-label="Popitry çalışma alanları"/)
 assert.match(layout,/if \(mobile\) toggle\("mobile"\)/)
 assert.match(shell,/aria-label="Menü"/)
 for(const p of POPITRY_WORKSPACES) assert.equal((source.match(new RegExp('<WorkspacePane id="'+p.id+'"',"g"))||[]).length,1)
 assert.match(layout,/aria-current=\{active === item.id/)
 assert.match(source,/adminToken \? popitryWorkspaceForHash\(location.hash\) : "overview"/)
})
test("important existing controls stay in their original functional bodies",()=>{
 for(const action of ["saveSiteControls","saveUiTheme","saveLiveProduct","archiveLiveProduct","saveStoreSettings","updateLiveOrder","confirmCashOnDeliveryPayment","submitTwoFactor","updateLiveDispute","toggleStaff","sendPopiMessage"])
  assert.match(source,new RegExp("onClick=\\{(?:\\(\\) => )?"+action))
 assert.match(source,/id="web-widget-editor"/)
 assert.match(source,/Taslağı gerçek arayüzde önizle/)
 assert.match(source,/Ana sayfa düzenini yayınla/)
 assert.match(source,/Yayın API bağlantısı doğrulanmadı/)
 assert.doesNotMatch(source,/onClick=\{(?:deploy|rollback|executeSql|runShell)/)
})

test("focused subtasks preserve deep links and all 203 existing handlers plus read-only verification and explicit web poster control",()=>{
 const ids=Object.values(POPITRY_TASKS).flat().map(t=>t.id)
 assert.equal(ids.length,16)
 for(const id of ids){
  assert.equal(popitryTaskForHash("#"+id),id)
  assert.equal((source.match(new RegExp('<TaskPane id="'+id+'"',"g"))||[]).length,1)
 }
 assert.equal(popitryTaskForHash("#web-widget-editor"),"site-settings")
 assert.equal(popitryTaskForHash("#system"),"security")
 assert.equal(popitryTaskForHash("#connection-details"),"security")
 assert.equal(popitryTaskForHash("#__proto__"),"overview")
 assert.equal((source.match(/\bonClick=/g)||[]).length,75)
 assert.equal((source.match(/\bonChange=/g)||[]).length,125)
 assert.equal((source.match(/id="splash-show-on-web"[^\n]*setSplashShowOnWeb\(event.target.checked\)/g)||[]).length,1)
 assert.match(source,/planSiteControlSave\(base, siteControlDraft, latest\)/)
 assert.equal((source.match(/\bon(?:DragStart|DragOver|Drop|DragEnd|Load)=/g)||[]).length,5)
 assert.match(source,/data-task=\{id\} hidden=\{id !== active\}/)
})
test("only active workspace reads are automatically scheduled and unavailable lists are explicit",()=>{
 assert.match(source,/queryKey: \["popitry-control-center", "live-products", adminToken\],\s*enabled: Boolean\(adminToken && activeWorkspace === "catalog"\)/)
 assert.match(source,/queryKey: \["popitry-control-center", "site-settings", adminToken\],\s*enabled: Boolean\(adminToken && activeWorkspace === "site"\)/)
 assert.match(source,/queryKey: \["popitry-control-center", "live-orders", adminToken\],\s*enabled: Boolean\(adminToken && activeWorkspace === "orders"\)/)
 assert.match(source,/liveProductsError \? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı/)
 assert.match(source,/liveStoresError \? <Text size="small" className="text-ui-fg-error">Kayıtlar alınamadı/)
 assert.match(source,/value == null \|\| !Number.isFinite\(Number\(value\)\) \? "—"/)
})

test("compact one-navigation design retains advanced controls and truthful primary metrics",()=>{
 assert.match(source,/aria-label="Öncelikli mağaza göstergeleri"/)
 for(const label of ["Bekleyen sipariş","Düşük stoklu kayıt","Ödenmiş sipariş · 30 gün","Mağaza kaydı"]) assert.ok(source.includes(label))
 assert.match(source,/Tüm sayılar ve satış raporu/)
 assert.match(source,/id="connection-details"/)
 assert.match(source,/Gelişmiş bağlantılar ve kayıtlar/)
 assert.match(source,/onClick=\{closeEditorSession\}/)
 assert.match(source,/details key=\{active\}/)
 assert.match(source,/to="\/popitry\/editor"/)
 assert.match(layout,/Gelişmiş sistem araçları/)
 for(const route of ["/orders","/products","/sellers","/messages","/inventory","/settings"]) assert.ok(layout.includes(route))
})

test("native Canvas link has canonical protected destination without replacing the Popitry web editor",()=>{
 const legacy=readFileSync(new URL("../../backend/src/admin/routes/popitry-control/page.tsx",import.meta.url),"utf8")
 const ci=readFileSync(new URL("../../.github/workflows/popitry-admin-validation.yml",import.meta.url),"utf8")
 const editor=readFileSync(new URL("../src/routes/popitry-editor/popitry-editor.tsx",import.meta.url),"utf8")
 for(const candidate of [source,legacy]){
  assert.ok(candidate.includes('const CANVAS_URL = "https://popitry-canvas-studio.pages.dev/"'))
  assert.ok(candidate.includes('href={CANVAS_URL} target="_blank" rel="noopener noreferrer">Flutter Canvas girişini aç'))
  assert.ok(candidate.includes('Flutter Canvas ayrı ve yetki gerektiren bir çalışma alanıdır'))
  assert.ok(candidate.includes('düzenleme belgesi ve Flutter yayınlama akışı henüz doğrulanmadı'))
  assert.ok(!candidate.includes('fluttercanvas-studio.pages.dev'))
 }
 assert.ok(source.includes('to={{ hash: "#web-widget-editor" }}'))
 assert.ok(legacy.includes('https://popitry-mercur-admin.pages.dev/popitry#web-widget-editor'))
 assert.ok(source.includes('const CUSTOMER_STORE_URL = "https://popitry-plus.popitrycompny.workers.dev/"'))
 assert.ok(ci.includes('VITE_MEDUSA_STOREFRONT_URL: https://popitry-plus.popitrycompny.workers.dev/'))
 assert.ok(!ci.includes('popitry-customer-web.pages.dev'))
 assert.ok(editor.includes('to="/popitry#web-widget-editor"'))
})

test("overview labels match real API scope and mixed-currency sales are not shown as TRY",()=>{
 const grid=source.slice(source.indexOf('aria-label="Öncelikli mağaza göstergeleri"'),source.indexOf("Hızlı işlemler"));
 const expression=grid.slice(grid.indexOf("{[")+1,grid.indexOf(".map("));
 const readCards=new Function("stats","salesAnalytics","dashboardLoading","dashboardError","salesAnalyticsLoading","salesAnalyticsError","formatNumber","formatMoney","return "+expression);
 const formatNumber=v=>v==null||!Number.isFinite(Number(v))?"—":Number(v).toLocaleString("tr-TR");
 const formatMoney=()=>{throw Error("Do not display mixed currency total as TRY")};
 const cards=readCards({pendingOrders:0,lowStockProducts:2,totalStores:6,totalRevenue:142},{analytics:{paidOrderCount:3}},false,false,false,false,formatNumber,formatMoney);
 assert.deepEqual(cards.map(({label,value})=>[label,value]),[["Bekleyen sipariş","0"],["Düşük stoklu kayıt","2"],["Ödenmiş sipariş · 30 gün","3"],["Mağaza kaydı","6"]]);
 const errored=readCards({},undefined,false,false,true,true,formatNumber,formatMoney);
 assert.equal(errored[2].loading,true);assert.equal(errored[2].error,true);assert.equal(errored[2].value,"—");assert.equal(errored[3].error,false);
 assert.match(grid,/\{loading \? <Skeleton/);assert.match(grid,/\{error \? "—" : value\}/);
});


// Site-control draft and sparse update contract, no provider calls.
const settings={siteName:'Popitry',logoUrl:'logo-old',faviconUrl:'icon-old',siteDescription:'visible',announcementText:'hello',appKillSwitch:false,maintenanceMode:false,homeHeader:{brandName:'Popitry',webLogoUrl:'logo-old',webFaviconUrl:'icon-old',webAnnouncementText:'hello',webWidgetOrder:['hero'],homeCategoryIds:['1']},splashScreen:{enabled:true,durationSeconds:4,slides:[{image:'old'}],mode:'carousel'},commerce:{paymentMethods:{cash_on_delivery:{enabled:true}}}};
const read=s=>readSiteControlSnapshot(s);
const clone=x=>structuredClone(x);
test('clean drafts adopt genuine new server settings; dirty drafts survive unrelated changes',()=>{
 const base=read(settings), incoming=read({...settings,siteName:'Other name'});
 assert.equal(siteControlReconcile(base,base.values,incoming),'adopt');
 const draft=clone(base.values);draft.splashScreen.durationSeconds=5;
 const unrelated=read({...settings,homeHeader:{...settings.homeHeader,homeCategoryIds:['2']},commerce:{foo:1}});
 assert.equal(siteControlReconcile(base,draft,unrelated),'preserve');
 assert.equal(siteControlReconcile(base,draft,incoming),'conflict');
});
test('sparse changed leaves preserve unrelated settings and undefined web poster default',()=>{
 const base=read(settings),draft=clone(base.values);draft.splashScreen.durationSeconds=5;
 const latest=read({...settings,splashScreen:{...settings.splashScreen,slides:[{image:'new'}]},homeHeader:{...settings.homeHeader,webWidgetOrder:['search','hero']}});
 const result=planSiteControlSave(base,draft,latest);
 assert.deepEqual(result,{kind:'save',payload:{splashScreen:{durationSeconds:5}}});
 assert.equal(Object.hasOwn(result.payload.splashScreen,'showOnWeb'),false);
});
test('poster explicit false and true are the only changed fields',()=>{
 const base=read(settings),draft=clone(base.values);draft.splashScreen.showOnWeb=false;
 assert.deepEqual(planSiteControlSave(base,draft,base),{kind:'save',payload:{splashScreen:{showOnWeb:false}}});
 const disabled=read({...settings,splashScreen:{...settings.splashScreen,showOnWeb:false}});
 const enabled=clone(disabled.values);enabled.splashScreen.showOnWeb=true;
 assert.deepEqual(planSiteControlSave(disabled,enabled,disabled),{kind:'save',payload:{splashScreen:{showOnWeb:true}}});
});
test('brand media and announcement update only their existing paired aliases',()=>{
 const base=read(settings),draft=clone(base.values);draft.logoUrl='logo-new';draft.announcementText='message';
 assert.deepEqual(planSiteControlSave(base,draft,base),{kind:'save',payload:{logoUrl:'logo-new',announcementText:'message',homeHeader:{webLogoUrl:'logo-new',webAnnouncementText:'message'}}});
});
test('maintenance pair remains consistent and unrelated field saves do not toggle it',()=>{
 const base=read(settings),draft=clone(base.values);draft.maintenanceMode=true;
 assert.deepEqual(planSiteControlSave(base,draft,base),{kind:'save',payload:{maintenanceMode:true,appKillSwitch:false}});
 const d2=clone(base.values);d2.siteName='Brand';
 assert.deepEqual(planSiteControlSave(base,d2,base),{kind:'save',payload:{siteName:'Brand'}});
});
test('stale controlled field or hidden alias change blocks writes; no changes is a no-op',()=>{
 const base=read(settings),draft=clone(base.values);draft.logoUrl='new';
 assert.deepEqual(planSiteControlSave(base,base.values,base),{kind:'none'});
 for(const latest of [read({...settings,siteName:'changed by another operator'}),read({...settings,homeHeader:{...settings.homeHeader,webLogoUrl:'external-alias'}})]){
   assert.equal(planSiteControlSave(base,draft,latest).kind,'conflict');
 }
});
test('successful readback converges draft and baseline without overwriting user edits',()=>{
 const base=read(settings),draft=clone(base.values);draft.splashScreen.durationSeconds=5;
 const saved=read({...settings,splashScreen:{...settings.splashScreen,durationSeconds:5}});
 assert.equal(siteControlReconcile(base,draft,saved),'adopt');
 const inFlight=clone(draft);inFlight.splashScreen.durationSeconds=6;
 assert.equal(siteControlReconcile(base,inFlight,saved),'conflict');
});
