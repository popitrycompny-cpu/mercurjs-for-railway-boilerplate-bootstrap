import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {pageWindow,productReceipt,orderReceipt,storeReceipt,archiveReceipt,adminTaskStatus} from "../src/lib/popitry-manage-contracts.ts"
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
 assert.equal((source.match(/\bonClick=/g)||[]).length,77)
 assert.equal((source.match(/\bonChange=/g)||[]).length,125)
 assert.equal((source.match(/id="splash-show-on-web"[^\n]*setSplashShowOnWeb\(event.target.checked\)/g)||[]).length,1)
 assert.match(source,/planSiteControlSave\(base, siteControlDraft, latest\)/)
 assert.equal((source.match(/\bon(?:DragStart|DragOver|Drop|DragEnd|Load)=/g)||[]).length,5)
 assert.match(source,/data-task=\{id\} hidden=\{id !== active\}/)
})
test("only active workspace reads are automatically scheduled and unavailable lists are explicit",()=>{
 assert.match(source,/queryKey: \["popitry-control-center", "live-products", adminToken, liveProductPage\],\s*enabled: Boolean\(adminToken && activeWorkspace === "catalog"\)/)
 assert.match(source,/queryKey: \["popitry-control-center", "site-settings", adminToken\],\s*enabled: Boolean\(adminToken && activeWorkspace === "site"\)/)
 assert.match(source,/queryKey: \["popitry-control-center", "live-orders", adminToken, liveOrderPage\],\s*enabled: Boolean\(adminToken && activeWorkspace === "orders"\)/)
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
 assert.match(source,/nav aria-label="Bölüm içi kısayollar"/)
 assert.match(source,/aria-current=\{active === item.id \? "location" : undefined\}/)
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


// Exact handler regression, with isolated server response/row fixtures only.
const categoryStart=source.indexOf('  const saveLiveCategory = async () => {');
const categoryEnd=source.indexOf('  const archiveLiveCategory',categoryStart);
assert.ok(categoryStart>=0&&categoryEnd>categoryStart);
const makeCategoryHandler=new Function('categoryName','categoryEditId','adminRequest','setCategoryMessage','setCategorySaveBusy','setCategoryName','setCategoryEditId','refetchLiveCategories','refetchDashboard',source.slice(categoryStart,categoryEnd).replace(/adminRequest<[^\n]+?>\(/g,'adminRequest(')+'\nreturn saveLiveCategory;');
async function categoryFixture({id='category-fixture',name='Yeni Kategori',response,readback,existing}={}){
  const row=existing||{id:'category-fixture',name:'Eski',slug:'koru-url',is_active:false,isActive:false,profile:{description:'Korunacak açıklama',sortOrder:7},description:'Korunacak açıklama'};
  const calls=[],messages=[],busy=[],names=[],ids=[],reads=[];
  const run=makeCategoryHandler(name,id,async(path,method,payload)=>{
    calls.push({path,method,payload});
    if(method==='GET')return readback??{data:[response?.data??{...row,_id:row.id,isActive:row.is_active,description:row.profile.description}]};
    if(response!==undefined)return response;
    // Simulate exact v82 sparse category update field contract; only fixture row.
    for(const key of ['name','slug','is_active'])if(key in payload)row[key]=payload[key];
    if('description' in payload)row.profile={...row.profile,description:payload.description};
    return {data:{...row,_id:row.id,isActive:row.is_active,description:row.profile.description}};
  },v=>messages.push(v),v=>busy.push(v),v=>names.push(v),v=>ids.push(v),async()=>{reads.push('categories')},async()=>{reads.push('dashboard')});
  await run();return {row,calls,messages,busy,names,ids,reads};
}
test('rename sends only name and preserves inactive status, description and existing URL',async()=>{
 const f=await categoryFixture();
 assert.deepEqual(f.calls,[{path:'/api/categories/category-fixture',method:'PUT',payload:{name:'Yeni Kategori'}},{path:'/api/categories?limit=100&page=1&search=Yeni%20Kategori',method:'GET',payload:undefined}]);
 assert.equal(f.row.is_active,false);assert.equal(f.row.slug,'koru-url');assert.equal(f.row.profile.description,'Korunacak açıklama');assert.equal(f.row.profile.sortOrder,7);
 assert.deepEqual(f.names,['']);assert.deepEqual(f.ids,['']);assert.match(f.messages.at(-1),/API.*doğrulandı/);assert.doesNotMatch(f.messages.at(-1),/müşteri.*yayınlandı/i);
});
test('new category generates Turkish transliterated slug and preserves creation defaults',async()=>{
 const f=await categoryFixture({id:'',name:'İçecek & Çığ',response:{data:{id:'new-fixture',name:'İçecek & Çığ',slug:'icecek-cig',isActive:true,description:''}}});
 assert.deepEqual(f.calls,[{path:'/api/categories',method:'POST',payload:{name:'İçecek & Çığ',slug:'icecek-cig',is_active:true,description:''}},{path:'/api/categories?limit=100&page=1&search=%C4%B0%C3%A7ecek%20%26%20%C3%87%C4%B1%C4%9F',method:'GET',payload:undefined}]);
 assert.deepEqual(f.ids,['']);
});
test('new category without supported slug cannot issue blank category URL',async()=>{
 const f=await categoryFixture({id:'',name:'✨'});assert.equal(f.calls.length,0);assert.match(f.messages.at(-1),/adres/i);
});
test('malformed HTTP success/missing, wrong ID or wrong name receipt is not a saved category',async()=>{
 for(const response of [{},{success:false},{data:{id:'wrong',name:'Yeni Kategori'}},{data:{id:'category-fixture',name:'Farklı'}}]){
   const f=await categoryFixture({response});assert.equal(f.calls.length,1);assert.deepEqual(f.names,[]);assert.deepEqual(f.ids,[]);assert.match(f.messages.at(-1),/doğrulanamadı/i);assert.deepEqual(f.reads,['categories']);
 }
});
test('valid-shaped create receipt still requires exact persisted slug and active state',async()=>{
 for(const data of [{id:'new-fixture',name:'Yeni Kategori',slug:'wrong',isActive:true,description:''},{id:'new-fixture',name:'Yeni Kategori',slug:'yeni-kategori',isActive:false,description:''}]){
 const f=await categoryFixture({id:'',response:{data}});assert.deepEqual(f.names,[]);assert.match(f.messages.at(-1),/doğrulanamadı/i);
 }
});
test('independent GET wrong id, changed status or missing data does not report a verified save',async()=>{
 for(const readback of [{data:[]},{data:[{id:'wrong',name:'Yeni Kategori',slug:'koru-url',isActive:false,description:'Korunacak açıklama'}]},{data:[{id:'category-fixture',name:'Yeni Kategori',slug:'koru-url',isActive:true,description:'Korunacak açıklama'}]},{}]){
 const f=await categoryFixture({readback});assert.equal(f.calls.filter(c=>c.method==='PUT').length,1);assert.equal(f.calls.filter(c=>c.method==='GET').length,1);assert.deepEqual(f.names,[]);assert.match(f.messages.at(-1),/doğrulanamadı/i);
 }
});


const product={name:'Fixture product',sku:'SKU',description:'Desc',category_id:'category',store_id:'store',seller_id:'seller',price:25,sale_price:null,stock_available:3,status:'active',image_url:'https://fixture.invalid/image'};
const store={name:'Store',slug:'store-1',status:'approved',commissionRate:10,logo:'',coverImage:'',design:{slogan:'Fixture',badgeText:'',backgroundColor:'#ffffff',primaryColor:'#000000',accentColor:'#abcdef',textColor:'#111111'}};
test('actual v82 page/limit/total receipt supports bounded real navigation, not a fake page count',()=>{
 assert.deepEqual(pageWindow({data:[{}],total:51,page:2,limit:50},2,50),{page:2,total:51,totalPages:2,canPrev:true,canNext:false});
 assert.deepEqual(pageWindow({data:[],total:0,page:1,limit:50},1,50),{page:1,total:0,totalPages:1,canPrev:false,canNext:false});
 for(const bad of [{},{success:false,data:[],total:51,page:2,limit:50},{data:[{},{}],total:51,page:2,limit:50},{data:[],total:51,page:1,limit:50},{data:[],total:51,page:2,limit:12},{data:[],total:1001,page:2,limit:50},{data:[],total:51,page:2,limit:50,pagination:{totalPages:9}}])assert.equal(pageWindow(bad,2,50),null);
});
test('product receipt must match actual persisted id and all fields; malformed/generic success does not verify',()=>{
 const row={id:'p',_id:'p',...product};
 assert.equal(productReceipt({data:row},product,'p'),true);assert.equal(productReceipt({data:row},product,''),true);
 for(const bad of [{},{success:true},{success:false,data:row},{data:{...row,_id:'wrong'}},{data:{...row,price:26}},{data:{...row,seller_id:null}},{data:{...row,stock_available:null}}])assert.equal(productReceipt(bad,product,'p'),false);
});
test('status or COD receipt validates exact order identity and state, not bare success',()=>{
 assert.equal(orderReceipt({data:{id:'o',status:'shipped'}},'o','shipped'),true);
 assert.equal(orderReceipt({success:true,data:{id:'o',payment_status:'paid',payment_method:'cash_on_delivery'}},'o','paid',true),true);
 for(const bad of [{},{success:true},{data:{id:'x',status:'shipped'}},{data:{id:'o',status:'processing'}},{success:false,data:{id:'o',status:'shipped'}}])assert.equal(orderReceipt(bad,'o','shipped'),false);
 assert.equal(orderReceipt({data:{id:'o',payment_status:'paid',payment_method:'cash_on_delivery'}},'o','paid',true),false);
 assert.equal(orderReceipt({success:true,data:{id:'o',payment_status:'paid',payment_method:'card'}},'o','paid',true),false);
});
test('store receipt checks success, canonical approved status and persisted design fields',()=>{
 const row={id:'s',name:store.name,slug:store.slug,status:'active',commission_rate:10,logo:'',coverImage:'',design:store.design};
 assert.equal(storeReceipt({success:true,data:row},'s',store),true);
 for(const bad of [{},{success:true},{success:false,data:row},{success:true,data:{...row,status:'pending'}},{success:true,data:{...row,commission_rate:11}},{success:true,data:{...row,design:{...row.design,slogan:'Other'}}}])assert.equal(storeReceipt(bad,'s',store),false);
});
test('archive acknowledges only explicit success; panel error overrides green connection',()=>{
 assert.equal(archiveReceipt({success:true}),true);
 for(const bad of [{},{success:false},{success:'true'},null])assert.equal(archiveReceipt(bad),false);
 assert.deepEqual(adminTaskStatus({connected:true,checking:false,globalError:false,localError:true,ready:true}),{tone:'warning',text:'Genel bağlantı var; bu bölümün verisi alınamadı'});
 assert.equal(adminTaskStatus({connected:true,checking:false,globalError:true,localError:false,ready:false}).tone,'error');
 assert.equal(adminTaskStatus({connected:true,checking:false,globalError:false,localError:false,ready:true}).tone,'ready');
});
