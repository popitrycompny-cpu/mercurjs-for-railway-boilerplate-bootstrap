import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
test('product edit carries exact source revision, uses current session and locks seller store association',()=>{
 assert.match(source,/setProductEditRevision\(product.sellerRevision\?\?null\)/)
 assert.match(source,/expectedRevision:productEditRevision,expectedAt:productEditUpdatedAt/)
 assert.match(source,/disabled=\{Boolean\(productEditId\)\} value=\{productStoreId\}/)
 assert.match(source,/BigInt\(value.sellerRevision\)<=BigInt\(productEditRevision!\)/)
 assert.match(source,/Ürünün kaydedilmiş güncel durumu doğrulandı/)
})
test('archive has explicit observed revision and verifies persisted inactive state',()=>{
 assert.match(source,/"DELETE",\{expectedRevision:product.sellerRevision,expectedAt:product.updatedAt\}/)
 assert.match(source,/response.operation!=="archive"/)
 assert.match(source,/response.data.status!=="inactive"/)
 assert.match(source,/BigInt\(response.sellerRevision\)<=BigInt\(product.sellerRevision\)/)
})
