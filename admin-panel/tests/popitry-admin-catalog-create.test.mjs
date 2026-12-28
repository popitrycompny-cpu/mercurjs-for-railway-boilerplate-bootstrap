import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const s=readFileSync(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
test('catalog requests server pages instead of truncation and validates exact current totals',()=>{
 assert.match(s,/live-products",adminToken,productPage/)
 assert.match(s,/\/api\/products\?limit=50&page=\$\{productPage\}/)
 assert.match(s,/v.data.length!==Math.min\(50,Math.max\(0,v.total-\(productPage-1\)\*50\)\)/)
 assert.match(s,/setProductPage\(p=>p\+1\)/)
 assert.doesNotMatch(s.slice(s.indexOf('id="products"'),s.indexOf('{productMessage ?',s.indexOf('id="products"'))),/ilk 50 kayıt içinden/)
})
test('creation retains one request key across uncertain replies and only clears verified result or explicit reset',()=>{
 assert.match(s,/productCreateKeyRef.current=key/)
 assert.match(s,/sessionStorage.setItem\("popitry-admin-product-request",key\)/)
 assert.match(s,/requestKey:pendingProductKey\(\)/)
 assert.match(s,/value.operation!=="create"/)
 assert.match(s,/clearProductKey\(\)\s*setProductPage\(1\)/)
 assert.match(s,/Önceki ürün isteğinin sonucunu katalogdan kontrol ettiniz mi/)
})
