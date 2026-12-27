import test from "node:test"
import assert from "node:assert/strict"
import { normalizeMerchandiseIds, appendMerchandiseId, readPublicHomeCategories } from "../src/lib/popitry-home-merchandising.ts"
import { readWidgetLayout, layoutPayload, moveWidget } from "../src/lib/popitry-web-widget-layout.ts"
test("only bounded ordered distinct real catalog ID syntax is accepted", () => {
  assert.deepEqual(normalizeMerchandiseIds(["p1","p1", null, "https://x", "p2","p3"], 2), ["p1","p2"])
  assert.deepEqual(normalizeMerchandiseIds(undefined, 8), [])
  assert.deepEqual(normalizeMerchandiseIds(Array.from({length:12},(_,i)=>"p"+i),8),Array.from({length:8},(_,i)=>"p"+i))
  assert.deepEqual(appendMerchandiseId(["p1"],"p2",[{id:"p3"}],8), ["p1"])
  assert.deepEqual(appendMerchandiseId(["p1"],"p2",[{id:"p2"}],8), ["p1","p2"])
  assert.deepEqual(moveWidget(["p1","p2"],"p2","p1"), ["p2","p1"])
})
test("category picker only includes active top-level records and public GET", async () => {
  const result = await readPublicHomeCategories("https://isolated.test/categories/home", async (target,init) => {
    assert.equal(target,"https://isolated.test/categories/home"); assert.equal(init.method,"GET"); assert.equal(init.headers.authorization,undefined)
    return Response.json({success:true,data:[{id:"a",name:"Real",parentId:null,level:0,isActive:true},{id:"b",name:"Child",parentId:"a",level:1,isActive:true},{id:"c",name:"Inactive",parentId:null,level:0,isActive:false},{id:"a",name:"Duplicate",level:0,isActive:true}]})
  })
  assert.deepEqual(result,[{id:"a",name:"Real"}])
  await assert.rejects(readPublicHomeCategories("https://isolated.test/categories/home",async()=>Response.json({success:false})))
})
test("layout payload preserves existing hero and controls; ordered merch selectors reset to automatic", () => {
  const layout = readWidgetLayout({heroProductId:"hero",heroSideProductId:"side",showHero:false,featuredProductIds:["p2","p1","bad id"],homeCategoryIds:["c2","c1"]},[],[])
  const payload = layoutPayload(layout).homeHeader
  assert.equal(payload.heroProductId,"hero"); assert.equal(payload.heroSideProductId,"side"); assert.equal(payload.showHero,false)
  assert.deepEqual(payload.featuredProductIds,["p2","p1"]); assert.deepEqual(payload.homeCategoryIds,["c2","c1"])
  assert.deepEqual(layoutPayload(readWidgetLayout({},[],[])).homeHeader.featuredProductIds,[])
})
