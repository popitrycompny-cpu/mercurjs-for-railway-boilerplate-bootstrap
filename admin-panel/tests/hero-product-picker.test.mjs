import test from 'node:test'
import assert from 'node:assert/strict'
import { readPublicHeroCatalog, normalizeHeroProductId } from '../src/lib/popitry-hero-products.ts'
import { readWidgetLayout, layoutPayload } from '../src/lib/popitry-web-widget-layout.ts'
const url='https://isolated.example.test/api/products/public'
test('hero catalog is public GET, preserves real ids, ignores unavailable products and validates response',async()=>{
 const fixture={success:true,data:[{id:'p-live',name:'Gerçek ürün',price:100,salePrice:80,status:'active',stock:{available:3}},{id:'p-empty',name:'Stok yok',price:10,status:'active',stock:{available:0}},{id:'p-draft',name:'Taslak',price:20,status:'inactive',stock:{available:2}}]}
 const result=await readPublicHeroCatalog(url,2, async (target,init)=>{assert.equal(target,url+'?limit=100&page=2');assert.equal(init.method,'GET');assert.equal(init.headers.authorization,undefined);return Response.json(fixture)})
 assert.deepEqual(result.products,[{id:'p-live',name:'Gerçek ürün',price:80}]);assert.equal(result.hasNext,false)
 await assert.rejects(readPublicHeroCatalog(url,1,async()=>Response.json({success:false,data:[]})))
})
test('real product identifiers match storefront constraints; auto is empty and invalid is discarded',()=>{
 assert.equal(normalizeHeroProductId('prod-a:123._'), 'prod-a:123._');assert.equal(normalizeHeroProductId(''), '');assert.equal(normalizeHeroProductId('X'.repeat(129)), '');assert.equal(normalizeHeroProductId('https://example.com'),'')
 const layout=readWidgetLayout({heroProductId:'prod-a',heroSideProductId:'prod-b'},[],[])
 assert.equal(layout.heroProductId,'prod-a');assert.equal(layout.heroSideProductId,'prod-b');assert.equal(layoutPayload(layout).homeHeader.heroProductId,'prod-a');assert.equal(layoutPayload(layout).homeHeader.heroSideProductId,'prod-b')
})
