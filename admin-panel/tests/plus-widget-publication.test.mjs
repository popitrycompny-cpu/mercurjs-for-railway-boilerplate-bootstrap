import test from 'node:test'
import assert from 'node:assert/strict'
import {loadPlusWidgetLayout,publishPlusWidgetOrder,readPublishedPlusLayout,getPlusWidgetOrder} from '../src/lib/popitry-plus-layout.ts'
const schema='popitry-plus-widgets-v1',layout={slug:'home-plus',schema,status:'DRAFT',revision:1,blocks:[{type:'store',enabled:true}]}
const publicRow={success:true,data:{slug:'home-plus',schema,published:true,revision:1,blocks:layout.blocks}}
const empty={slug:'home-plus',schema,status:'EMPTY',revision:0,blocks:[]}
test('valid load distinguishes explicit empty and rejects unrecognized schema',async()=>{
 assert.equal((await loadPlusWidgetLayout(async()=>({success:true,page:empty}))).revision,0)
 assert.deepEqual(getPlusWidgetOrder(await loadPlusWidgetLayout(async()=>({success:true,page:layout}))),['store'])
 await assert.rejects(loadPlusWidgetLayout(async()=>({success:true,page:{...layout,schema:'legacy'}})),/doğrulanamadı/)
})
test('save then publish exact revision then independent public readback',async()=>{
 const calls=[]
 const result=await publishPlusWidgetOrder({current:empty,order:['store'],isCurrent:()=>true,request:async(path,method,body)=>{
  calls.push([path,method,body]);return calls.length===1?{success:true,page:layout}:{success:true,revision:1,status:'PUBLISHED'}
 },readPublished:async()=>{calls.push(['public']);return publicRow}})
 assert.equal(result.status,'PUBLISHED')
 assert.equal(calls[0][2].expectedRevision,0);assert.equal(calls[1][2].expectedRevision,1)
 assert.deepEqual(calls[2],['public'])
})
test('duplicate or invalid order fails before writing',async()=>{
 let count=0
 for(const order of [['store','store'],['arbitrary-html']]) await assert.rejects(publishPlusWidgetOrder({current:layout,order,isCurrent:()=>true,request:async()=>{count++},readPublished:async()=>publicRow}))
 assert.equal(count,0)
})
test('existing exact draft publishes without another save; published retry only reads',async()=>{
 const calls=[]
 const base={order:['store'],isCurrent:()=>true,request:async(path)=>{calls.push(path);return {success:true,status:'PUBLISHED',revision:1}},readPublished:async()=>publicRow}
 await publishPlusWidgetOrder({...base,current:layout})
 assert.deepEqual(calls,['/api/pages/publish/home-plus'])
 calls.length=0
 await publishPlusWidgetOrder({...base,current:{...layout,status:'PUBLISHED'}})
 assert.deepEqual(calls,[])
})
test('ambiguous save or wrong revision cannot trigger publication',async()=>{
 let count=0
 await assert.rejects(publishPlusWidgetOrder({current:empty,order:['store'],isCurrent:()=>true,request:async()=>{count++;throw Error('network')},readPublished:async()=>publicRow}),/network/)
 assert.equal(count,1)
 count=0
 await assert.rejects(publishPlusWidgetOrder({current:empty,order:['store'],isCurrent:()=>true,request:async()=>{count++;return {success:true,page:{...layout,revision:2}}},readPublished:async()=>publicRow}),/doğrulanamadı/)
 assert.equal(count,1)
})
test('old session cannot publish after a delayed save',async()=>{
 let current=true,count=0
 await assert.rejects(publishPlusWidgetOrder({current:empty,order:['store'],isCurrent:()=>current,request:async()=>{count++;current=false;return {success:true,page:layout}},readPublished:async()=>publicRow}),/oturumu değişti/)
 assert.equal(count,1)
})
test('independent public revision mismatch is not reported as success',async()=>{
 await assert.rejects(publishPlusWidgetOrder({current:layout,order:['store'],isCurrent:()=>true,request:async()=>({success:true,status:'PUBLISHED',revision:1}),readPublished:async()=>({...publicRow,data:{...publicRow.data,revision:2}})}),/doğrulanamadı/)
})
test('public readback deliberately never sends admin credentials',async()=>{
 await readPublishedPlusLayout('https://example.invalid',async(_url,options)=>{
  assert.equal(options.credentials,'omit')
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.authorization,undefined)
  return Response.json(publicRow)
 })
})

test('existing Mercury control center separates widget revision publication from core settings',async()=>{
 const {readFile}=await import('node:fs/promises')
 const source=await readFile(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
 assert.match(source,/publishPlusWidgetOrder\(\{/)
 assert.match(source,/readPublishedPlusLayout\(PUBLIC_PLUS_LAYOUT_URL\)/)
 assert.match(source,/Reflect.deleteProperty\(layoutSettings.homeHeader, "webWidgetOrder"\)/)
 assert.match(source,/disabled=\{plusControlDisabled[\s\S]*?Ek widget revizyonunu yayınla/)
 assert.match(source,/queryClient.setQueryData\(\["popitry-control-center","plus-widget-revision",session\]/)
})
test('Mercury optional editor invalidates stale sessions and refuses further writes until reload',async()=>{
 const {readFile}=await import('node:fs/promises')
 const source=await readFile(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
 const scope=source.slice(source.indexOf('async function plusAdminRequest'),source.indexOf('const plusLayoutQuery'))
 assert.match(scope,/if \(!current\(\)\) throw[\s\S]*?fetch\(/)
 assert.match(scope,/response.json\(\)[\s\S]*?if \(!current\(\)\) throw[\s\S]*?response.status === 401/)
 assert.match(source,/setPlusNeedsReload\(true\)/)
 assert.match(source,/plusControlDisabled = [\s\S]*?plusNeedsReload/)
})

test('concurrent CMS asset opt-in is retained in core settings and preview without restoring legacy widget writer',async()=>{
 const {readFile}=await import('node:fs/promises')
 const source=await readFile(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
 assert.match(source,/layoutSettings = layoutPayload\(\{ order: webWidgetOrder, showHero: webShowHero, useCmsHeroImageLink/)
 assert.match(source,/Reflect.deleteProperty\(layoutSettings.homeHeader, "webWidgetOrder"\)/)
 assert.match(source,/homeHeader: \{[\s\S]*?webWidgetOrder, showHero: webShowHero, useCmsHeroImageLink/)
 assert.match(source,/setWebShowHero\(true\); setUseCmsHeroImageLink\(false\)/)
})
