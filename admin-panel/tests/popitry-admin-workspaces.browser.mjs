// Built application smoke test with in-browser fixtures only. No real external requests or writes.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile, mkdir} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {createRequire} from 'node:module'
const {chromium}=createRequire('/tmp/popitry-admin-browser/package.json')('playwright')
const {releaseStatus}=await import('/tmp/popitry-release-fixture/release-status.mjs')
const root=resolve('admin-panel/dist')
const out=resolve('/tmp/popitry-admin-ui')
await mkdir(out,{recursive:true})
const types={'.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.woff2':'font/woff2'}
const server=createServer(async(req,res)=>{
  const path=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname)
  if(path!==root&&!path.startsWith(root+sep)){res.writeHead(404);res.end();return}
  try{const bytes=await readFile(path);res.writeHead(200,{'content-type':types[extname(path)]||'text/html'});res.end(bytes)}
  catch{res.writeHead(200,{'content-type':'text/html'});res.end(await readFile(resolve(root,'index.html')))}
})
await new Promise(ok=>server.listen(4173,'127.0.0.1',ok))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
const user={id:'fixture-admin',email:'fixture@example.invalid',first_name:'Test',last_name:'Admin',role:'super_admin'}
const store={id:'fixture-store',name:'Fixture Store',supported_currencies:[],supported_locales:[],default_sales_channel_id:null,default_region_id:null}
const fixture=(url,method,positive=false)=>{
 const p=url.pathname
 if(p.endsWith('/health'))return [200,{status:'ok',service:'popitry-mercur-api',timestamp:new Date().toISOString()}]
 if(p.endsWith('/admin/users/me'))return [200,{user}]
 if(/\/admin\/stores?\b/.test(p))return [200,{store,stores:[store],count:1}]
 if(p.includes('/functions/v1/')){
   if(p.endsWith('/api/dashboard/stats'))return [200,{stats:{totalProducts:0,totalOrders:0,totalCustomers:0,totalStores:0,totalUsers:0,totalRevenue:0,pendingOrders:0,lowStockProducts:0}}]
   if(p.endsWith('/api/settings')||p.endsWith('/api/settings/public')){
     const value={siteName:'Fixture',homeHeader:{brandName:'Fixture',webWidgetOrder:[],showHero:true,useCmsHeroImageLink:false,showFeaturedProducts:true,showCategories:true,showRecentProducts:true,heroProductId:'',heroSideProductId:'',featuredProductIds:[],homeCategoryIds:[]}}
     return [200,{success:true,settings:value,data:value}]
   }
   if(p.endsWith('/api/auth/me'))return [200,{user:{...user,status:'active',isActive:true,isBanned:false}}]
   if(positive){
     const entityRows={
       '/api/products': [{_id:'fixture-product-1',name:'FIXTURE ürün',sku:'FIXTURE-SKU',price:25,stock_available:3,status:'active',store_id:'fixture-store-1',category:'fixture-category-1'}],
       '/api/admin/users': [{id:'fixture-seller-1',name:'FIXTURE satıcı',email:'seller@example.invalid',role:'seller',status:'active',sellerStatus:'pending',isActive:true},{id:'fixture-seller-readonly',name:'FIXTURE salt okunur satıcı',email:'readonly@example.invalid',role:'seller',status:'active',sellerStatus:'pending',isActive:true,isDemo:true}],
       '/api/stores': [{_id:'fixture-store-1',name:'FIXTURE mağaza',slug:'fixture-store',status:'active',owner_id:'fixture-seller-1',commission_rate:10}],
       '/api/categories': [{_id:'fixture-category-1',name:'FIXTURE kategori',slug:'fixture-category',isActive:true}],
       '/api/media/assets': [],
       '/api/banners': [{_id:'fixture-banner-1',title:'FIXTURE banner',placement:'home',status:'active'}],
       '/api/reviews': [{_id:'fixture-review-1',title:'FIXTURE bekleyen yorum',status:'pending',comment:'İzole test',rating:4},{_id:'fixture-review-2',title:'FIXTURE onaylı yorum',status:'approved',comment:'İzole test',rating:5}],
       '/api/coupons': [{id:'fixture-coupon-1',code:'FIXTURE10',name:'FIXTURE kupon',discount_type:'percentage',discount_value:10,is_active:true}],
       '/api/orders': [{_id:'fixture-order-1',orderNumber:'FIXTURE-ORDER',userName:'FIXTURE müşteri',total:25,currency:'TRY',status:'delivered',paymentStatus:'pending',paymentMethod:'cash_on_delivery'}],
       '/api/returns': [{id:'fixture-return-1',orderId:'FIXTURE-ORDER',status:'requested',reason:'İzole test',requestedAmount:25},{id:'fixture-return-2',orderId:'FIXTURE-ORDER-2',status:'item_received',reason:'İzole test',requestedAmount:25}],
       '/api/disputes': [{id:'fixture-dispute-1',orderId:'FIXTURE-ORDER',subject:'FIXTURE uyuşmazlık',status:'open',priority:'normal'}],
       '/api/notifications': [],
     }
     for(const [path,data] of Object.entries(entityRows)) if(p.endsWith(path))return [200,{success:true,data,total:data.length,page:Number(url.searchParams.get('page')||1),limit:Number(url.searchParams.get('limit')||50)}]
     if(p.endsWith('/api/stores/fixture-store-1'))return [200,{success:true,data:entityRows['/api/stores'][0]}]
     if(p.endsWith('/api/ui/theme'))return [200,{primaryColor:'#111111',secondaryColor:'#666666',accentColor:'#aaaaaa',fontFamily:'Poppins',buttonRadius:12,cardRadius:12,darkMode:false}]
     if(p.endsWith('/api/security/stats'))return [200,{data:{totalAuditLogs:0,blockedIpCount:0,activeSessions:1,securityEvents:0}}]
     if(p.endsWith('/api/admin-v2/staff'))return [200,{success:true,data:[{id:'fixture-super',name:'FIXTURE yönetici',email:'super@example.invalid',role:'super_admin',status:'active',is_active:true,is_banned:false},{id:'fixture-staff',name:'FIXTURE personel',email:'staff@example.invalid',role:'staff',status:'active',is_active:true,is_banned:false}],pagination:{total:2,page:1,limit:100,totalPages:1},roleCounts:{super_admin:1,staff:1}}]
     if(p.endsWith('/api/admin-v2/integrations'))return [200,{success:true,integrations:[{integration_key:'popi',name:'FIXTURE Popi',category:'ai',provider:'openai-compatible',base_url:'https://example.invalid',model:'',enabled:false,has_secret:false}]}]
     if(p.endsWith('/api/admin-v2/automations'))return [200,{success:true,data:[{id:'fixture-flow',name:'FIXTURE otomasyon',trigger:'order.created',action:'notify_admin',isActive:true,executionCount:0},{id:'fixture-flow-unsupported',name:'FIXTURE bağlı olmayan otomasyon',trigger:'unknown',action:'unknown',isActive:false,executionCount:0}]}]
     if(p.endsWith('/api/finance/summary'))return [200,{success:true,summary:{orderRevenueByCurrency:{},financeGrossByCurrency:{},commissionsByCurrency:{},sellerNetByCurrency:{},pendingPayoutByCurrency:{},paidPayoutByCurrency:{},paidOrderCount:0,financeRecordCount:0,ledgerEntryCount:0,payoutRequestCount:0,pendingPayoutCount:0}}]
   }
   // Other API states deliberately unavailable, not simulated as successful records.
   return [503,{message:'Isolated fixture: unavailable'}]
 }
 return [200,{user,store,stores:[store],count:0,notifications:[],regions:[],sales_channels:[],plugins:[],currencies:[],locales:[]}]
}
const sections=[['Genel bakış','overview'],['Siteyi düzenle','site'],['Ürün ve satıcı','catalog'],['Siparişler','orders'],['Sistem','system'],['Geliştir ve yayınla','develop']]
try{
 for(const width of [390,768,1440]){
   const context=await browser.newContext({viewport:{width,height:950},serviceWorkers:'block'})
   const page=await context.newPage(), errors=[], actualWrites=[], reads=[],releaseRequests=[],providerCalls=[]
   const releaseProvider=async(url,init)=>{
     assert.equal(init.method,'GET');assert.equal(init.redirect,'manual')
     const hdr=new Headers(init.headers)
     if(url==='https://popitry-mercur-api.onrender.com/admin/users/me')return new Response(JSON.stringify(hdr.get('authorization')==='Bearer fixture-medusa-jwt'?{user:{id:'fixture-admin'}}:{}),{status:hdr.get('authorization')==='Bearer fixture-medusa-jwt'?200:401})
     assert.equal(hdr.get('authorization'),null);assert.equal(hdr.get('cookie'),null);providerCalls.push(url)
     const json=(data,status=200)=>new Response(JSON.stringify(data),{status})
     const sha='a'.repeat(40)
     if(url.includes('popitry-ecommerce'))return json({},404)
     if(url.endsWith('/main')||url.endsWith('/master'))return json({commit:{sha}})
     if(url.includes('/pulls?'))return json([{number:17,head:{sha}}])
     if(url.includes('/actions/runs?'))return json({workflow_runs:[{id:1,head_sha:sha,status:'completed',conclusion:'success'},{id:2,head_sha:'b'.repeat(40),status:'completed',conclusion:'success'}]})
     if(url.includes('popitry-seller-web'))return json({},503)
     return json({},200)
   }
   let releaseSession, sessionHeld=false, loadingPageSeen=false, sessionChecks=0, splashFixture
   const sessionGate=new Promise(ok=>{releaseSession=ok})
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{localStorage.setItem('popitry_adminium_sso_session',JSON.stringify({token:'isolated-fixture-token',expiresAt:Date.now()+3600000}));localStorage.setItem('medusa_auth_token','fixture-medusa-jwt')})
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url())
     if(url.origin===origin && !url.pathname.startsWith('/api/'))return route.continue()
     const method=req.method()
     const headers={'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization,content-type,apikey,x-publishable-api-key','access-control-allow-methods':'GET,OPTIONS'}
     if(method==='OPTIONS')return route.fulfill({status:204,headers})
     if(url.origin===origin&&url.pathname==='/api/release-status'){
       releaseRequests.push(method);const result=await releaseStatus(new Request(req.url(),{method,headers:await req.allHeaders()}),releaseProvider)
       return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()})
     }
     if(method!=='GET' && method!=='HEAD'){actualWrites.push(method+' '+url.pathname);return route.fulfill({status:403,headers,body:'{"message":"Blocked fixture write"}'})}
     if(url.pathname.includes('/functions/v1/')) reads.push(url.pathname)
     // No external request is ever continued.
     if(width===390 && url.pathname.endsWith('/admin/users/me')){
       sessionChecks++
       if(!loadingPageSeen){
         loadingPageSeen=true
         return route.fulfill({status:503,headers:{...headers,'retry-after':'30','x-popitry-mercury-unready':'1'},body:'{"message":"MERCURY_UPSTREAM_NOT_READY"}'})
       }
       if(!sessionHeld){sessionHeld=true;await sessionGate}
     }
     const [status,data]=fixture(url,method);if(splashFixture&&url.pathname.endsWith('/api/settings')&&data.settings){data.settings.splashScreen={...splashFixture};data.data.splashScreen={...splashFixture}}return route.fulfill({status,headers,body:JSON.stringify(data)})
   })
   await page.goto(origin,{waitUntil:'domcontentloaded'})
   const nav=page.getByRole('navigation',{name:'Popitry çalışma alanları'})
   if(width===390){
     const pending=page.getByRole('heading',{name:/Yönetici oturumu kontrol ediliyor|Checking your admin session/})
     await pending.waitFor({timeout:15000})
     await page.getByText('Popitry',{exact:true}).first().waitFor()
     await page.getByText(/Oturum doğrulanana kadar yönetim alanı kapalı kalır/).waitFor()
     await page.screenshot({animations:'disabled',path:out+'/390-branded-cold-start.png'})
     await page.waitForTimeout(120_000)
     try{assert.equal(await pending.isVisible(),true);assert.equal(await nav.count(),0);assert.equal(sessionHeld,true);assert.equal(loadingPageSeen,true);assert.equal(sessionChecks,2)}finally{releaseSession()}
     console.log('120-second cold-start fixture: explicit loading response, bounded retry and fail-closed pending; then verified user')
   }
   const mobile=width<1024
   await page.getByRole('heading',{name:'Hızlı işlemler'}).waitFor({timeout:25000})
   if(mobile){await page.getByRole('button',{name:'Menü',exact:true}).click();await nav.waitFor();await page.screenshot({animations:'disabled',path:out+'/'+width+'-menu.png'});await page.getByRole('button',{name:'Gelişmiş sistem araçları'}).click();await page.getByRole('link',{name:'Mesajlar',exact:true}).waitFor();await page.getByRole('button',{name:'Gelişmiş sistem araçları'}).click()}
   else await nav.waitFor({timeout:25000})
   assert.equal(reads.some(p=>/\/api\/(products|orders|stores|categories|settings|notifications|returns)(?:\/|$)/.test(p)),false,'overview does not preload unrelated workspace data')
   for(const [label,id] of sections){
     if(mobile && !await nav.isVisible()){await page.getByRole('button',{name:'Menü',exact:true}).click();await nav.waitFor()}
     await nav.getByRole('link',{name:label,exact:true}).click()
     await page.locator('[data-workspace="'+id+'"]').waitFor({state:'visible'})
     assert.equal(await page.locator('[data-workspace]:visible').count(),1)
     if(mobile) await nav.waitFor({state:'hidden'})
     else {assert.equal(await nav.locator('[aria-current="page"]').count(),1);const box=await nav.boundingBox();assert.ok(box&&box.width<=width&&box.x>=0&&box.x+box.width<=width+2,'navigation must fit viewport '+width)}
     await page.locator('#popitry-workspace-top').scrollIntoViewIfNeeded()
     await page.screenshot({animations:'disabled',path:out+'/'+width+'-'+id+'.png'})
     if(id==='develop'){
       const panel=page.getByRole('region',{name:'Salt okunur sürüm durumu'})
       await panel.waitFor()
       assert.equal(releaseRequests.length,0,'status is on demand, not polling')
       await panel.getByRole('button',{name:'Sürüm durumunu kontrol et'}).click()
       await panel.getByText('Canlı adresler',{exact:true}).waitFor({timeout:25000})
       assert.deepEqual(releaseRequests,['GET'])
       assert.ok(providerCalls.length>0)
       await panel.getByText(/Depo özel veya anonim okuma erişimi yok/).waitFor()
       await panel.getByText('HTTP 503',{exact:true}).waitFor()
       await panel.getByText(/Dağıtım SHA'sı doğrulanmadı/).waitFor()
       await page.screenshot({animations:'disabled',path:out+'/'+width+'-release-status-loaded.png'})
       const actualProviderReads=providerCalls.length
       await page.evaluate(()=>localStorage.removeItem('medusa_auth_token'))
       await panel.getByRole('button',{name:'Sürüm durumunu kontrol et'}).click()
       await panel.getByRole('alert').waitFor()
       assert.deepEqual(releaseRequests,['GET','GET'])
       assert.equal(providerCalls.length,actualProviderReads,'unauthorized status cannot read providers')
       await page.evaluate(()=>localStorage.setItem('medusa_auth_token','fixture-medusa-jwt'))
       console.log(width+'px: actual same-origin SDK status GET traverses real Pages adapter, missing SDK JWT denies provider reads; provider failures honest')
     }
     const tasks=page.locator('[data-workspace="'+id+'"]:visible [data-task]')
     if(await tasks.count()){
       const taskNav=page.locator('[data-workspace="'+id+'"]:visible').getByRole('navigation',{name:'Bölüm içi kısayollar'})
       const links=taskNav.locator('a[href*="#"]')
       for(let i=0;i<await links.count();i++){
         const link=links.nth(i), hash=(await link.getAttribute('href')).split('#').pop()
         await link.click()
         await page.locator('[data-task="'+hash+'"]:visible').waitFor()
         assert.equal(await page.locator('[data-task]:visible').count(),1)
         assert.equal(await taskNav.locator('[aria-current="location"]').count(),1)
         const task=page.locator('[data-task="'+hash+'"]:visible')
         if(['banners','sellers','stores','products','marketing','reviews','orders','aftercare','notifications'].includes(hash)){
           await task.getByText('Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.',{exact:true}).first().waitFor({timeout:15000})
         }
         await taskNav.scrollIntoViewIfNeeded()
         await page.screenshot({animations:'disabled',path:out+'/'+width+'-task-'+hash+'.png'})
         if(hash==='apps'){
           const canvas=task.getByRole('link',{name:'Flutter Canvas girişini aç',exact:true})
           await canvas.waitFor()
           assert.equal(await canvas.getAttribute('href'),'https://popitry-canvas-studio.pages.dev/')
           assert.equal(await canvas.getAttribute('target'),'_blank')
           assert.equal(await canvas.getAttribute('rel'),'noopener noreferrer')
           assert.match(await task.getByRole('link',{name:'Popitry görsel düzenleyicisini aç',exact:true}).getAttribute('href'),/#web-widget-editor$/)
           await task.getByText(/düzenleme belgesi ve Flutter yayınlama akışı henüz doğrulanmadı/).waitFor()
           assert.equal(await task.locator('a[href*="fluttercanvas-studio.pages.dev"]').count(),0)
           assert.equal(await task.getByRole('link',{name:'Müşteri sitesini aç',exact:true}).getAttribute('href'),'https://popitry-plus.popitrycompny.workers.dev/')
         }
         if(hash==='sellers'){
           await task.locator('summary').filter({hasText:'Yeni satıcı ve mağaza oluştur'}).click()
           await task.getByRole('button',{name:'Satıcı ve mağaza oluştur',exact:true}).waitFor()
           await page.screenshot({animations:'disabled',path:out+'/'+width+'-seller-form.png'})
           await task.locator('summary').filter({hasText:'Yeni satıcı ve mağaza oluştur'}).click()
         }
         if(hash==='products'){
           await task.getByRole('button',{name:'Yeni ürün ekle'}).click()
           await task.getByRole('heading',{name:'Yeni Popitry ürünü'}).waitFor()
           await task.getByRole('button',{name:'Canlı kataloğa kaydet'}).scrollIntoViewIfNeeded()
           await page.screenshot({animations:'disabled',path:out+'/'+width+'-product-form.png'})
           await task.getByRole('button',{name:'Vazgeç',exact:true}).click()
           assert.equal(await task.getByRole('heading',{name:'Yeni Popitry ürünü'}).count(),0)
         }
       }
     }
   }
   await page.goto(origin+'/popitry#web-widget-editor',{waitUntil:'domcontentloaded'})
   await page.locator('#web-widget-editor').waitFor({state:'visible',timeout:20000})
   assert.equal(await page.locator('[data-workspace]:visible').count(),1)
   assert.equal(await page.locator('[data-workspace="site"]').isVisible(),true)
   const editor=page.locator('#web-widget-editor')
   const recheck=editor.getByRole('button',{name:'Kaydı doğrula (yazmaz)',exact:true})
   await recheck.click()
   await editor.getByRole('status').filter({hasText:'Yeni kayıt yapılmadı. Yönetim kaydı: doğrulandı. Müşteri API: doğrulandı.'}).waitFor({timeout:15000})
   await editor.getByRole('checkbox',{name:'Ana vitrin ve kampanyalar',exact:true}).uncheck()
   await recheck.click()
   await editor.getByRole('status').filter({hasText:'tam doğrulanamadı'}).waitFor({timeout:15000})
   assert.equal(await editor.getByRole('checkbox',{name:'Ana vitrin ve kampanyalar',exact:true}).isChecked(),false)
   assert.equal(await editor.getByRole('button',{name:'Ana sayfa düzenini yayınla',exact:true}).isEnabled(),true)
   assert.equal(actualWrites.length,0,'layout readback must not write')
   await page.screenshot({animations:'disabled',path:out+'/'+width+'-layout-readback.png'})
   await page.goto(origin+'/popitry#connection-details',{waitUntil:'domcontentloaded'})
   await page.locator('#connection-details').waitFor({state:'visible',timeout:20000})
   await page.waitForFunction(()=>document.getElementById('connection-details')?.open===true)
   assert.equal(await page.locator('#connection-details').evaluate(el=>el.open),true)
   // Directory from the one sidebar/drawer, with real task links and deep disclosures.
   if(mobile){await page.getByRole('button',{name:'Menü',exact:true}).click();await page.getByRole('link',{name:'Tüm işlemler',exact:true}).waitFor()}
   await page.getByRole('link',{name:'Tüm işlemler',exact:true}).click()
   const directory=page.getByRole('region',{name:'Tüm işlemler dizini'})
   await directory.waitFor({timeout:20000})
   assert.equal(await directory.locator('a').count(),54)
   await page.screenshot({animations:'disabled',path:out+'/'+width+'-operation-directory.png'})
   const search=directory.getByRole('searchbox',{name:'İşlem ara'})
   await search.fill('geri al')
   await directory.getByRole('link',{name:/Panel içinden kod yayınla ve geri al/}).waitFor()
   assert.match(await directory.getByRole('link',{name:/Panel içinden kod yayınla ve geri al/}).innerText(),/Canlı bağlantı doğrulanmadı/)
   await search.fill('ödeme')
   await directory.getByRole('link',{name:/Kart ve havale/}).waitFor()
   assert.match(await directory.getByRole('link',{name:/Kart ve havale/}).innerText(),/Canlı bağlantı doğrulanmadı/)
   await page.screenshot({animations:'disabled',path:out+'/'+width+'-operation-search.png'})
   await directory.getByRole('link',{name:/Kapıda ödeme ayarları/}).click()
   await page.locator('#payment-settings').waitFor({state:'visible'})
   await page.waitForFunction(()=>document.getElementById('payment-settings')?.open===true)
   await page.getByRole('button',{name:'Ödeme ayarlarını kaydet',exact:true}).waitFor()
   await page.goto(origin+'/popitry#all-actions',{waitUntil:'domcontentloaded'})
   await directory.waitFor()
   await search.fill('satıcı oluştur')
   await directory.getByRole('link',{name:/Satıcı ve mağaza oluştur/}).click()
   await page.waitForFunction(()=>document.getElementById('new-seller')?.open===true)
   await page.getByRole('button',{name:'Satıcı ve mağaza oluştur',exact:true}).waitFor()
   for(const id of ['maintenance-settings','mobile-splash-settings','logistics-settings']){
     await page.goto(origin+'/popitry#'+id,{waitUntil:'domcontentloaded'})
     await page.locator('#'+id).waitFor({state:'visible'})
     await page.waitForFunction(id=>document.getElementById(id)?.open===true,id)
     if(id==='mobile-splash-settings'){
       const web=page.locator('#splash-show-on-web'),native=page.locator('#splash-enabled');await web.waitFor();assert.equal(await web.isChecked(),true,'omitted web setting defaults on');const nativeBefore=await native.isChecked();await web.uncheck();assert.equal(await native.isChecked(),nativeBefore,'web control does not change native gate');
       splashFixture={enabled:true,showOnWeb:false};await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#splash-enabled')?.checked===true&&document.querySelector('#splash-show-on-web')?.checked===false);
       await page.screenshot({animations:'disabled',path:out+'/'+width+'-splash-web-off.png'});await web.check();assert.equal(await native.isChecked(),true);splashFixture=undefined;
     }
   }
   console.log(width+'px: operation directory, 54 entries, Turkish payment/seller search and five direct settings disclosures verified')
   assert.equal(actualWrites.length,0,'no writer request expected in fixture navigation')
   assert.deepEqual(errors,[])
   console.log(width+'px: six workspace routes and all 16 focused task links verified; direct editor deep link verified; no writes, external calls or page errors')
   await context.close()
 }
 // Generic protected connection failure: the branded recovery card cannot
 // mount workspace data or imply that credentials failed. No live requests.
 {
   const context=await browser.newContext({viewport:{width:1440,height:950},serviceWorkers:'block'})
   const page=await context.newPage(),requests=[]
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url())
     if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue()
     requests.push(req.method()+' '+url.pathname)
     return route.fulfill({status:503,headers:{'content-type':'application/json'},body:'{"message":"Isolated service unavailable"}'})
   })
   await page.goto(origin+'/popitry#overview',{waitUntil:'domcontentloaded'})
   await page.getByRole('heading',{name:'Yönetim sunucusuna ulaşılamadı'}).waitFor({timeout:15000})
   await page.getByRole('button',{name:'Bağlantıyı tekrar dene'}).waitFor()
   await page.getByText(/Son başarısız deneme/).waitFor()
   assert.equal(await page.getByRole('navigation',{name:'Popitry çalışma alanları'}).count(),0)
   assert.ok(requests.every(x=>x.startsWith('GET ')))
   await page.screenshot({animations:'disabled',path:out+'/1440-branded-admin-error.png'})
   await context.close()
 }
 // Positive synthetic records: only mock GET responses, never production data or submitted actions.
 {
   const context=await browser.newContext({viewport:{width:1440,height:950},serviceWorkers:'block'})
   const page=await context.newPage(),errors=[],actualWrites=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{localStorage.setItem('popitry_adminium_sso_session',JSON.stringify({token:'isolated-fixture-token',expiresAt:Date.now()+3600000}))})
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url())
     if(url.origin===origin && !url.pathname.startsWith('/api/'))return route.continue()
     const headers={'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization,content-type,apikey,x-publishable-api-key','access-control-allow-methods':'GET,OPTIONS'}
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
     if(!['GET','HEAD'].includes(req.method())){actualWrites.push(req.method()+' '+url.pathname);return route.fulfill({status:403,headers,body:'{"message":"Blocked fixture write"}'})}
     const [status,data]=fixture(url,req.method(),true);return route.fulfill({status,headers,body:JSON.stringify(data)})
   })
   const task=async(hash,id=hash)=>{
     await page.goto(origin+'/popitry#'+hash,{waitUntil:'domcontentloaded'})
     const pane=page.locator('[data-task="'+id+'"]:visible');await pane.waitFor({timeout:25000});return pane
   }
   let pane=await task('products')
   await pane.getByText('FIXTURE ürün',{exact:true}).waitFor()
   await pane.getByRole('button',{name:'Düzenle',exact:true}).click()
   await pane.getByRole('button',{name:'Canlı kataloğa kaydet'}).waitFor()
   await pane.getByRole('button',{name:'Vazgeç',exact:true}).click()
   await pane.getByRole('button',{name:'Arşivle',exact:true}).waitFor()
   pane=await task('sellers')
   await pane.getByText('FIXTURE satıcı',{exact:true}).waitFor()
   for(const name of ['Onayla','Reddet','Askıya al'])assert.equal(await pane.getByRole('button',{name,exact:true}).isEnabled(),true)
   assert.equal(await pane.getByText('FIXTURE salt okunur satıcı',{exact:true}).count(),0)
   await page.locator('[data-workspace="catalog"]:visible').locator('summary').filter({hasText:'Filtreler'}).click()
   await page.locator('[data-workspace="catalog"]:visible').getByLabel('Arşiv ve test kayıtlarını göster').check()
   const readonlyRow=pane.locator('div.rounded-md.border.p-3').filter({has:page.getByText('FIXTURE salt okunur satıcı',{exact:true})})
   await readonlyRow.waitFor()
   assert.equal(await readonlyRow.getByRole('button',{name:'Onayla',exact:true}).isEnabled(),false)
   await page.locator('[data-workspace="catalog"]:visible').getByLabel('Arşiv ve test kayıtlarını göster').uncheck()
   pane=await task('stores')
   await pane.getByRole('button',{name:'Mağazayı yönet'}).click()
   await pane.getByRole('button',{name:'Mağaza ayarlarını kaydet'}).waitFor()
   await pane.getByRole('button',{name:'Kapat',exact:true}).click()
   pane=await task('marketing')
   await pane.getByText('FIXTURE kategori',{exact:true}).waitFor()
   await pane.getByRole('button',{name:'Düzenle',exact:true}).click()
   await pane.getByRole('button',{name:'Değişiklikleri kaydet',exact:true}).waitFor()
   await pane.getByRole('button',{name:'Vazgeç',exact:true}).click()
   pane=await task('reviews')
   await pane.getByText('FIXTURE10 · FIXTURE kupon',{exact:true}).waitFor()
   for(const name of ['Yayınla','Gizle','Kupon oluştur','Pasifleştir'])await pane.getByRole('button',{name,exact:true}).first().waitFor()
   pane=await task('orders')
   await pane.getByText('FIXTURE-ORDER',{exact:true}).waitFor()
   assert.equal(await pane.getByRole('button',{name:'Ödeme tahsil edildi',exact:true}).isEnabled(),true)
   assert.equal(await pane.getByRole('button',{name:'Durumu kaydet',exact:true}).isEnabled(),false)
   pane=await task('aftercare')
   await pane.getByRole('button',{name:'Uyuşmazlığı kaydet'}).waitFor()
   for(const name of ['Onayla','Reddet','İade ödendi'])await pane.getByRole('button',{name,exact:true}).first().waitFor()
   await pane.getByPlaceholder('Gerçek ödeme sağlayıcısı iade işlem referansı').waitFor()
   pane=await task('security')
   await pane.getByText('FIXTURE personel',{exact:true}).waitFor()
   assert.equal(await pane.getByRole('button',{name:'Dondur',exact:true}).count(),2)
   assert.equal(await pane.getByRole('button',{name:'Dondur',exact:true}).first().isEnabled(),false)
   assert.equal(await pane.getByRole('button',{name:'Dondur',exact:true}).last().isEnabled(),true)
   pane=await task('ai')
   await pane.getByRole('button',{name:"Popi AI'ı kaydet"}).waitFor()
   await pane.getByText('AI sağlayıcısı bekleniyor',{exact:true}).waitFor()
   assert.equal(await pane.getByRole('button',{name:'Bağlantıyı test et',exact:true}).isEnabled(),false)
   assert.equal(await pane.getByRole('button',{name:'Mesaj gönder',exact:true}).isEnabled(),false)
   pane=await task('automations')
   await pane.getByText('FIXTURE bağlı olmayan otomasyon',{exact:true}).waitFor()
   await pane.getByText('Bu tetikleyici veya eylem otomatik olarak bağlı değil.',{exact:true}).waitFor()
   for(const name of ['Otomasyonu kaydet','Duraklat','Etkinleştir','Çalışma geçmişi','Sil'])await pane.getByRole('button',{name,exact:true}).first().waitFor()
   pane=await task('banners')
   await pane.getByText('FIXTURE banner',{exact:true}).waitFor()
   await pane.getByRole('button',{name:'Banner ekle',exact:true}).waitFor()
   pane=await task('theme')
   await pane.getByRole('button',{name:'Tema ayarlarını kaydet',exact:true}).waitFor()
   pane=await task('notifications')
   await pane.getByRole('button',{name:'Bildirimi kaydet ve gönder',exact:true}).waitFor()
   assert.deepEqual(actualWrites,[]);assert.deepEqual(errors,[])
   console.log('Positive isolated GET fixtures: existing product, seller, store, category, review, coupon, COD, return/dispute, staff, AI, automation, banner, theme and notification controls reachable; test record/owner guard and disabled AI preserved; no writes.')
   await context.close()
 }
 // Real server paging and route-specific mutation acknowledgements, synthetic
 // records only. All requests intercepted. Test both mobile and desktop.
 for(const width of [390,1440]){
   const context=await browser.newContext({viewport:{width,height:950},serviceWorkers:'block'})
   const page=await context.newPage(),errors=[],writes=[],reads=[],unexpected=[],seen=new Map()
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{localStorage.setItem('popitry_adminium_sso_session',JSON.stringify({token:'isolated-fixture-token',expiresAt:Date.now()+3600000}))})
   const stored=(n)=>({id:'fixture-store-'+n,_id:'fixture-store-'+n,name:'FIXTURE mağaza '+n,slug:'fixture-store-'+n,status:'active',owner_id:'fixture-owner-'+n,commission_rate:10,logo:'',coverImage:'',profile:{},design:{slogan:'',badgeText:'',backgroundColor:'#ffffff',primaryColor:'#4f46e5',accentColor:'#06b6d4',textColor:'#111827'}})
   const product=(n)=>({id:'fixture-product-'+n,_id:'fixture-product-'+n,name:'FIXTURE ürün '+n,sku:'FIXTURE-SKU-'+n,description:'Fixture description',price:25,sale_price:null,stock_available:3,status:'active',store_id:'fixture-store-'+n,seller_id:'fixture-owner-'+n,category_id:'fixture-category-'+n,category:'fixture-category-'+n,image_url:'',imageUrl:''})
   let orderTwo={id:'fixture-order-2',_id:'fixture-order-2',orderNumber:'FIXTURE-ORDER-2',status:'pending',paymentStatus:'pending',paymentMethod:'cash_on_delivery',total:25,currency:'TRY'}
   let archived=false, storedTwo=stored(2)
   page.on('dialog',dialog=>dialog.accept())
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url()),method=req.method()
     if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue()
     const headers={'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization,content-type,apikey','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS'}
     const fulfill=(status,data)=>route.fulfill({status,headers,body:JSON.stringify(data)})
     if(method==='OPTIONS')return route.fulfill({status:204,headers})
     const path=url.pathname.split('/api/').at(-1),n=Number(url.searchParams.get('page')||1),limit=Number(url.searchParams.get('limit')||50)
     if(method==='GET'){
       const lists={
         products:{data:n===2&&archived?[]:[product(n)],total:archived?50:51,limit:50},
         stores:{data:[n===2?storedTwo:stored(1)],total:101,limit:100},
         categories:{data:[{id:'fixture-category-'+n,_id:'fixture-category-'+n,name:'FIXTURE kategori '+n,slug:'fixture-category-'+n,isActive:true,description:''}],total:101,limit:100},
         orders:{data:[n===2?orderTwo:{...orderTwo,id:'fixture-order-1',_id:'fixture-order-1',orderNumber:'FIXTURE-ORDER-1'}],total:13,limit:12},
       }
       if(lists[path]){
         const item=lists[path];reads.push({path,page:n,limit})
         if(limit!==item.limit)return fulfill(400,{message:'Unexpected fixture limit'})
         return fulfill(200,{data:item.data,total:item.total,page:n,limit,pagination:{total:item.total,page:n,limit,totalPages:Math.ceil(item.total/limit)}})
       }
       if(path==='stores/fixture-store-1'||path==='stores/fixture-store-2')return fulfill(200,{success:true,data:path.endsWith('2')?storedTwo:stored(1)})
     }
     if(method==='PUT'||method==='DELETE'){
       const key=method+' '+path,count=(seen.get(key)||0)+1;seen.set(key,count)
       const body=method==='DELETE'?null:req.postDataJSON()
       writes.push({key,body})
       if(key==='PUT products/fixture-product-2')return fulfill(200,count===1?{}:{data:{id:'fixture-product-2',_id:'fixture-product-2',...body}})
       if(key==='DELETE products/fixture-product-2'){
         if(count===1)return fulfill(200,{})
         archived=true;return fulfill(200,{success:true,message:'Fixture accepted'})
       }
       if(key==='PUT orders/fixture-order-2/status'){
         if(count===1)return fulfill(200,{data:{id:'wrong-id',status:body.status}})
         orderTwo={...orderTwo,status:body.status};return fulfill(200,{data:orderTwo})
       }
       if(key==='PUT stores/fixture-store-2'){
         if(count===1)return fulfill(200,{success:true,data:{id:'wrong-store'}})
         storedTwo={...storedTwo,name:body.name,slug:body.slug,status:body.status==='approved'?'active':body.status,commission_rate:body.commissionRate,logo:body.logo,coverImage:body.coverImage,design:body.design}
         return fulfill(200,{success:true,data:storedTwo})
       }
     }
     if(!['GET','HEAD'].includes(method)){unexpected.push(method+' '+url.pathname);return fulfill(403,{message:'Blocked fixture write'})}
     const [status,data]=fixture(url,method,true);return fulfill(status,data)
   })
   const task=async hash=>{
     await page.goto(origin+'/popitry#'+hash,{waitUntil:'domcontentloaded'})
     const pane=page.locator('[data-task="'+hash+'"]:visible');await pane.waitFor({timeout:25000});return pane
   }
   const next=async(pane,label,first,second)=>{
     await pane.getByText(first,{exact:true}).waitFor({timeout:25000})
     const nav=pane.getByRole('navigation',{name:label+' sayfaları'})
     await nav.getByRole('button',{name:'Sonraki',exact:true}).click()
     await pane.getByText(second,{exact:true}).waitFor()
     assert.equal(await nav.getByRole('button',{name:'Sonraki',exact:true}).isEnabled(),false)
     assert.equal(await nav.getByRole('button',{name:'Önceki',exact:true}).isEnabled(),true)
     return nav
   }
   let pane=await task('products')
   await next(pane,'Ürün','FIXTURE ürün 1','FIXTURE ürün 2')
   if(width===1440){
     await pane.getByRole('button',{name:'Düzenle',exact:true}).click()
     await pane.getByText('Ürünü düzenle',{exact:true}).waitFor()
     await pane.locator('select').nth(2).getByRole('option',{name:/FIXTURE mağaza 2/}).waitFor({state:'attached'})
     await pane.getByRole('button',{name:'Canlı kataloğa kaydet'}).click()
     await pane.getByText(/Ürün kayıt yanıtı doğrulanamadı/).waitFor()
     assert.equal(await pane.getByText('Ürünü düzenle',{exact:true}).isVisible(),true)
     await pane.getByRole('button',{name:'Canlı kataloğa kaydet'}).click()
     await pane.getByText(/Ürün yönetim API kayıt yanıtıyla doğrulandı/).waitFor()
     assert.equal(await pane.getByText('Ürünü düzenle',{exact:true}).count(),0)
     assert.equal(writes[0].body.store_id,'fixture-store-2');assert.equal(writes[0].body.seller_id,'fixture-owner-2');assert.equal(writes[0].body.category_id,'fixture-category-2')
     await pane.getByRole('button',{name:'Arşivle',exact:true}).click()
     await pane.getByText(/Arşivleme yanıtı doğrulanamadı/).waitFor()
     await pane.getByRole('button',{name:'Arşivle',exact:true}).click()
     await pane.getByText(/Arşivleme isteği yönetim API tarafından onaylandı/).waitFor()
   }
   pane=await task('stores');await next(pane,'Mağaza','FIXTURE mağaza 1','FIXTURE mağaza 2')
   if(width===1440){
     await pane.getByRole('button',{name:'Mağazayı yönet'}).click()
     await pane.getByRole('button',{name:'Mağaza ayarlarını kaydet'}).click()
     await pane.getByText(/Mağaza kayıt yanıtı doğrulanamadı/).waitFor()
     await pane.getByRole('button',{name:'Mağaza ayarlarını kaydet'}).click()
     await pane.getByText(/Mağaza ayarı yönetim API yanıtıyla doğrulandı/).waitFor()
   }
   pane=await task('marketing');await next(pane,'Kategori','FIXTURE kategori 1','FIXTURE kategori 2')
   pane=await task('orders');await next(pane,'Sipariş','FIXTURE-ORDER-1','FIXTURE-ORDER-2')
   if(width===1440){
     await pane.locator('select').first().selectOption('processing')
     await pane.getByRole('button',{name:'Durumu kaydet',exact:true}).click()
     await pane.getByText(/Sipariş durum yanıtı doğrulanamadı/).waitFor()
     await pane.getByRole('button',{name:'Durumu kaydet',exact:true}).click()
     await pane.getByText(/Sipariş durumu yönetim API yanıtıyla doğrulandı/).waitFor()
   }
   await page.screenshot({animations:'disabled',path:out+'/'+width+'-real-page-controls-fixture.png'})
   for(const path of ['products','stores','categories','orders'])assert.ok(reads.some(r=>r.path===path&&r.page===2),'actual GET page=2, '+path)
   assert.equal(writes.length,width===1440?8:0);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
   console.log(width+'px: actual server page=2 for four lists, previous/next boundaries, product picker preserved, malformed and exact receipts distinguished (desktop writes synthetic only).')
   await context.close()
 }
 // Actual bundled category rename and independent GET receipt verification.
 // All requests terminate in the synthetic fixture, including the two PUTs.
 {
   const context=await browser.newContext({viewport:{width:1440,height:950},serviceWorkers:'block'})
   const page=await context.newPage(),errors=[],writes=[],verifyReads=[],unexpected=[]
   let row={_id:'fixture-category-1',id:'fixture-category-1',name:'FIXTURE pasif kategori',slug:'preserved-url',isActive:false,description:'Preserved description'}
   let malformed=false
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{localStorage.setItem('popitry_adminium_sso_session',JSON.stringify({token:'isolated-fixture-token',expiresAt:Date.now()+3600000}))})
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url()),method=req.method()
     if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue()
     const headers={'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization,content-type,apikey','access-control-allow-methods':'GET,PUT,OPTIONS'}
     const fulfill=(status,data)=>route.fulfill({status,headers,body:JSON.stringify(data)})
     if(method==='OPTIONS')return route.fulfill({status:204,headers})
     if(url.pathname.endsWith('/api/categories/fixture-category-1')&&method==='PUT'){
       const body=req.postDataJSON();writes.push(structuredClone(body))
       if(malformed)return fulfill(200,{})
       row={...row,...body};return fulfill(200,{data:row})
     }
     if(url.pathname.endsWith('/api/categories')&&method==='GET'){
       if(url.searchParams.has('search'))verifyReads.push(url.searchParams.get('search'))
       return fulfill(200,{data:[row],total:1,page:1,limit:100})
     }
     if(!['GET','HEAD'].includes(method)){unexpected.push(method+' '+url.pathname);return fulfill(403,{message:'Unrecognized fixture request'})}
     const [status,data]=fixture(url,method,true);return fulfill(status,data)
   })
   await page.goto(origin+'/popitry#marketing',{waitUntil:'domcontentloaded'})
   const pane=page.locator('[data-task="marketing"]:visible')
   await pane.getByText('FIXTURE pasif kategori',{exact:true}).waitFor({timeout:25000})
   await pane.getByText('Pasif',{exact:true}).waitFor()
   await pane.getByRole('button',{name:'Düzenle',exact:true}).click()
   await pane.getByPlaceholder('Kategori adını düzenle').fill('FIXTURE yeni adı')
   await pane.getByRole('button',{name:'Değişiklikleri kaydet',exact:true}).click()
   await pane.getByText(/Kategori kaydı yönetim API okumasıyla doğrulandı/).waitFor()
   await pane.getByText('FIXTURE yeni adı',{exact:true}).waitFor()
   assert.deepEqual(writes,[{name:'FIXTURE yeni adı'}])
   assert.deepEqual(verifyReads,['FIXTURE yeni adı'])
   assert.equal(row.slug,'preserved-url');assert.equal(row.isActive,false);assert.equal(row.description,'Preserved description')
   await pane.getByText('Pasif',{exact:true}).waitFor()
   await pane.getByText('preserved-url',{exact:true}).waitFor()
   await page.screenshot({animations:'disabled',path:out+'/1440-category-verified-fixture.png'})
   malformed=true
   await pane.getByRole('button',{name:'Düzenle',exact:true}).click()
   await pane.getByPlaceholder('Kategori adını düzenle').fill('FIXTURE belirsiz')
   await pane.getByRole('button',{name:'Değişiklikleri kaydet',exact:true}).click()
   await pane.getByText(/Kategori kayıt yanıtı doğrulanamadı/).waitFor()
   assert.equal(await pane.getByPlaceholder('Kategori adını düzenle').inputValue(),'FIXTURE belirsiz')
   await page.screenshot({animations:'disabled',path:out+'/1440-category-unverified-fixture.png'})
   assert.equal(writes.length,2);assert.equal(verifyReads.length,1);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
   console.log('Category rename: actual bundled inactive category retains slug/description/status; independent GET verified; malformed receipt leaves editor intact with no false success or retry. Fixture only.')
   await context.close()
 }
 // User-visible site settings save wiring. All PUTs terminate in this local in-memory
 // route fixture; no request continues to an Adminium, Commerce or production host.
 {
   const context=await browser.newContext({viewport:{width:1440,height:950},serviceWorkers:'block'})
   const page=await context.newPage(),errors=[],writes=[],publicReads=[],unexpected=[]
   let saved={siteName:'Fixture',homeHeader:{brandName:'Fixture'},splashScreen:{enabled:true,durationSeconds:4,image:''}}
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{localStorage.setItem('popitry_adminium_sso_session',JSON.stringify({token:'isolated-fixture-token',expiresAt:Date.now()+3600000}));localStorage.setItem('medusa_auth_token','fixture-medusa-jwt')})
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url()),method=req.method()
     if(url.origin===origin&&!url.pathname.startsWith('/api/'))return route.continue()
     const headers={'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization,content-type,apikey,x-publishable-api-key','access-control-allow-methods':'GET,PUT,HEAD,OPTIONS'}
     const fulfill=(status,data)=>route.fulfill({status,headers,body:JSON.stringify(data)})
     if(method==='OPTIONS')return route.fulfill({status:204,headers})
     if(url.pathname.endsWith('/api/settings/public')&&method==='GET'){publicReads.push(structuredClone(saved));return fulfill(200,{success:true,data:saved})}
     if(url.pathname.endsWith('/api/settings')&&method==='GET')return fulfill(200,{success:true,settings:saved,data:saved})
     if(url.pathname.endsWith('/api/settings')&&method==='PUT'&&url.pathname.includes('/adminium-api/')){
       const body=req.postDataJSON();writes.push(structuredClone(body))
       saved={...saved,...body,homeHeader:{...saved.homeHeader,...body.homeHeader},splashScreen:{...saved.splashScreen,...body.splashScreen}}
       return fulfill(200,{success:true,settings:saved,data:saved})
     }
     if(method!=='GET'&&method!=='HEAD'){unexpected.push(method+' '+url.pathname);return fulfill(403,{message:'Blocked fixture write'})}
     const [status,data]=fixture(url,method,true);return fulfill(status,data)
   })
   await page.goto(origin+'/popitry#mobile-splash-settings',{waitUntil:'domcontentloaded'})
   const web=page.locator('#splash-show-on-web'),native=page.locator('#splash-enabled'),save=page.getByRole('button',{name:'Site ayarlarını kaydet',exact:true})
   const saveAndRead=async expected=>{
     const reads=publicReads.length
     await save.click()
     await page.waitForFunction(()=>document.body.textContent.includes('Ayarlar kaydedildi. Yönetim kaydı: doğrulandı. Müşteri API: doğrulandı.'))
     await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Site ayarlarını kaydet'&&!b.disabled));assert.equal(writes.length,expected);assert.ok(publicReads.length>reads)
   }
   await page.waitForFunction(()=>document.querySelector('#splash-enabled')?.checked===true&&document.querySelector('#splash-show-on-web')?.checked===true)
   await save.click()
   await page.getByText(/Kaydedilecek site değişikliği yok/).waitFor()
   assert.equal(writes.length,0,'untouched defaults do not write')
   const duration=page.locator('#mobile-splash-settings input[type=number]')
   await duration.fill('5')
   // Another workspace updates homepage ordering. A refresh must preserve
   // the local poster edit and the sparse save must preserve that other work.
   saved={...saved,homeHeader:{...saved.homeHeader,webWidgetOrder:['hero','search'],homeCategoryIds:['unrelated-category']}}
   const refresh=()=>Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/api/settings')&&r.request().method()==='GET'),page.getByRole('button',{name:'Yenile',exact:true}).click()])
   await refresh();assert.equal(await duration.inputValue(),'5')
   await saveAndRead(1);assert.deepEqual(writes[0],{splashScreen:{durationSeconds:5}})
   assert.deepEqual(saved.homeHeader.homeCategoryIds,['unrelated-category'])
   assert.equal(Object.hasOwn(saved.splashScreen,'showOnWeb'),false)
   await web.uncheck();assert.equal(await native.isChecked(),true);await saveAndRead(2);assert.deepEqual(writes[1],{splashScreen:{showOnWeb:false}});assert.equal(saved.splashScreen.enabled,true)
   await page.reload({waitUntil:'domcontentloaded'})
   await page.waitForFunction(()=>document.querySelector('#splash-enabled')?.checked===true&&document.querySelector('#splash-show-on-web')?.checked===false)
   await duration.fill('6')
   await saveAndRead(3);assert.deepEqual(writes[2],{splashScreen:{durationSeconds:6}});assert.equal(saved.splashScreen.showOnWeb,false)
   await web.check();await saveAndRead(4);assert.deepEqual(writes[3],{splashScreen:{showOnWeb:true}});assert.equal(saved.splashScreen.enabled,true)
   // A conflicting controlled field changed while a local draft existed.
   await duration.fill('8')
   saved={...saved,splashScreen:{...saved.splashScreen,durationSeconds:7,title:'External operator update'}}
   await refresh()
   await page.getByText(/Sunucudaki site ayarları değişti/).waitFor()
   assert.equal(await duration.inputValue(),'8')
   await save.click();await page.getByText(/Kayıtlı site ayarları bu taslaktan sonra değişti/).waitFor()
   assert.equal(writes.length,4,'stale controlled draft must not write')
   await page.screenshot({animations:'disabled',path:out+'/1440-site-draft-conflict-fixture.png'})
   page.once('dialog',dialog=>dialog.accept())
   await page.getByRole('button',{name:'Kayıtlı ayarları yeniden yükle',exact:true}).click()
   await page.waitForFunction(()=>document.querySelector('#mobile-splash-settings input[type=number]')?.value==='7')
   await page.getByText(/Kayıtlı site ayarları yeniden okundu/).waitFor()
   // Preflight catches newer server data even before a periodic refresh.
   await duration.fill('9');saved={...saved,siteName:'External preflight change'}
   await save.click();await page.getByText(/Kayıtlı site ayarları bu taslaktan sonra değişti/).waitFor()
   assert.equal(await duration.inputValue(),'9');assert.equal(writes.length,4)
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
   console.log('Site controls: no-op, unrelated refresh preserves draft and sparse update, web poster off/on, dirty conflict and preflight block, explicit discard reload; independent fixture readers only, no real writes')
   await context.close()
 }
}finally{await browser.close();server.close()}
