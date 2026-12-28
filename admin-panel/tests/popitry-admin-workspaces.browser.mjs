// Built application smoke test with in-browser fixtures only. No real external requests or writes.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile, mkdir} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {createRequire} from 'node:module'
const {chromium}=createRequire('/tmp/popitry-admin-browser/package.json')('playwright')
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
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
const user={id:'fixture-admin',email:'fixture@example.invalid',first_name:'Test',last_name:'Admin',role:'super_admin'}
const store={id:'fixture-store',name:'Fixture Store',supported_currencies:[],supported_locales:[],default_sales_channel_id:null,default_region_id:null}
const fixture=(url,method)=>{
 const p=url.pathname
 if(p==='/health')return [200,{status:'ok',service:'fixture-only',timestamp:'2026-12-28T00:00:00Z'}]
 if(p.endsWith('/admin/users/me'))return [200,{user}]
 if(/\/admin\/stores?\b/.test(p))return [200,{store,stores:[store],count:1}]
 if(p.includes('/functions/v1/')){
   if(p.endsWith('/api/dashboard/stats'))return [200,{stats:{totalProducts:0,totalOrders:0,totalCustomers:0,totalStores:0,totalUsers:0,totalRevenue:0,pendingOrders:0,lowStockProducts:0}}]
   if(p.endsWith('/api/settings')||p.endsWith('/api/settings/public'))return [200,{settings:{siteName:'Fixture',homeHeader:{brandName:'Fixture'}},data:{siteName:'Fixture',homeHeader:{brandName:'Fixture'}}}]
   if(p.endsWith('/api/auth/me'))return [200,{user:{...user,status:'active',isActive:true,isBanned:false}}]
   // Other API states deliberately unavailable, not simulated as successful records.
   return [503,{message:'Isolated fixture: unavailable'}]
 }
 return [200,{user,store,stores:[store],count:0,notifications:[],regions:[],sales_channels:[],plugins:[],currencies:[],locales:[]}]
}
const sections=[['Genel bakış','overview'],['Siteyi düzenle','site'],['Ürün ve satıcı','catalog'],['Siparişler','orders'],['Sistem','system'],['Geliştir ve yayınla','develop']]
try{
 for(const width of [390,768,1440]){
   const context=await browser.newContext({viewport:{width,height:950},serviceWorkers:'block'})
   const page=await context.newPage(), errors=[], actualWrites=[], reads=[]
   let releaseSession, sessionHeld=false
   const sessionGate=new Promise(ok=>{releaseSession=ok})
   page.on('pageerror',e=>errors.push(e.message))
   await page.addInitScript(()=>{localStorage.setItem('popitry_adminium_sso_session',JSON.stringify({token:'isolated-fixture-token',expiresAt:Date.now()+3600000}))})
   await page.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url())
     if(url.origin===origin && !url.pathname.startsWith('/api/'))return route.continue()
     const method=req.method()
     const headers={'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization,content-type,apikey,x-publishable-api-key','access-control-allow-methods':'GET,OPTIONS'}
     if(method==='OPTIONS')return route.fulfill({status:204,headers})
     if(method!=='GET' && method!=='HEAD'){actualWrites.push(method+' '+url.pathname);return route.fulfill({status:403,headers,body:'{"message":"Blocked fixture write"}'})}
     if(url.pathname.includes('/functions/v1/')) reads.push(url.pathname)
     // No external request is ever continued.
     if(width===390 && !sessionHeld && url.pathname.endsWith('/admin/users/me')){sessionHeld=true;await sessionGate}
     const [status,data]=fixture(url,method);return route.fulfill({status,headers,body:JSON.stringify(data)})
   })
   await page.goto(origin,{waitUntil:'domcontentloaded'})
   const nav=page.getByRole('navigation',{name:'Popitry çalışma alanları'})
   if(width===390){
     const pending=page.getByRole('heading',{name:/Yönetici oturumu kontrol ediliyor|Checking your admin session/})
     await pending.waitFor({timeout:15000})
     await page.waitForTimeout(85_000)
     try{assert.equal(await pending.isVisible(),true);assert.equal(await nav.count(),0);assert.equal(sessionHeld,true)}finally{releaseSession()}
     console.log('85-second delayed fixture session remains fail-closed pending instead of premature timeout')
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
     const tasks=page.locator('[data-workspace="'+id+'"]:visible [data-task]')
     if(await tasks.count()){
       const taskNav=page.locator('[data-workspace="'+id+'"]:visible').getByRole('navigation',{name:'Bölüm içi kısayollar'})
       const links=taskNav.locator('a[href*="#"]')
       for(let i=0;i<await links.count();i++){
         if(!await taskNav.locator('details').evaluate(el=>el.open)) await taskNav.locator('summary').click()
         const link=links.nth(i), hash=(await link.getAttribute('href')).split('#').pop()
         await link.click()
         await page.locator('[data-task="'+hash+'"]:visible').waitFor()
         assert.equal(await page.locator('[data-task]:visible').count(),1)
         assert.equal(await taskNav.locator('[aria-current="location"]').count(),1)
         if(await taskNav.locator('details').evaluate(el=>el.open)) await taskNav.locator('summary').click()
         const task=page.locator('[data-task="'+hash+'"]:visible')
         if(['banners','sellers','stores','products','marketing','reviews','orders','aftercare','notifications'].includes(hash)){
           await task.getByText('Kayıtlar alınamadı. Bu bölümdeki verileri yeniden yükle.',{exact:true}).first().waitFor({timeout:15000})
         }
         await taskNav.scrollIntoViewIfNeeded()
         await page.screenshot({animations:'disabled',path:out+'/'+width+'-task-'+hash+'.png'})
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
   await page.goto(origin+'/popitry#connection-details',{waitUntil:'domcontentloaded'})
   await page.locator('#connection-details').waitFor({state:'visible',timeout:20000})
   await page.waitForFunction(()=>document.getElementById('connection-details')?.open===true)
   assert.equal(await page.locator('#connection-details').evaluate(el=>el.open),true)
   assert.equal(actualWrites.length,0,'no writer request expected in fixture navigation')
   assert.deepEqual(errors,[])
   console.log(width+'px: six workspace routes and all 16 focused task links verified; direct editor deep link verified; no writes, external calls or page errors')
   await context.close()
 }
}finally{await browser.close();server.close()}
