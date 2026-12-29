import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { POPITRY_OPERATION_GROUPS, searchPopitryOperations, searchPopitryLimitations } from "../src/lib/popitry-operations.ts"
import { popitryWorkspaceForHash, popitryTaskForHash } from "../src/lib/popitry-admin-workspaces.ts"
const source=readFileSync(new URL("../src/routes/popitry/popitry.tsx",import.meta.url),"utf8")
const layout=readFileSync(new URL("../src/components/layout/main-layout/main-layout.tsx",import.meta.url),"utf8")
const ops=POPITRY_OPERATION_GROUPS.flatMap(g=>g.operations)
test("all 54 operation links are unique fixed current routes, not new worker commands",()=>{
 assert.equal(ops.length,54)
 assert.equal(new Set(ops.map(o=>o.id)).size,54)
 for(const o of ops){
  assert.match(o.target,/^(#[-a-z]+|\/[a-z][a-z\/-]+)$/)
  if(o.target.startsWith("#")) assert.ok(o.target==="#overview"||popitryWorkspaceForHash(o.target)!=="overview",o.target)
  else assert.ok(layout.includes(o.target)||o.target==="/popitry/editor",o.target)
 }
 assert.ok(layout.includes('hash:"#all-actions"'))
 assert.equal(popitryTaskForHash("#all-actions"),"all-actions")
 assert.equal(popitryTaskForHash("#new-seller"),"sellers")
 for(const anchor of ["maintenance-settings","mobile-splash-settings","logistics-settings","payment-settings"]){
  assert.equal(popitryTaskForHash("#"+anchor),"site-settings")
  assert.match(source,new RegExp('id="'+anchor+'"'))
 }
 assert.match(source,/id="new-seller"/)
 assert.match(source,/target instanceof HTMLDetailsElement\) target.open = true/)
})
test("Turkish search finds available operations and clearly separates unresolved capabilities",()=>{
 const find=q=>searchPopitryOperations(q).flatMap(g=>g.operations)
 for(const q of ["ödeme","odeme"]){
  assert.ok(find(q).some(o=>o.id==="card"&&o.status==="not-connected"))
  assert.ok(find(q).some(o=>o.id==="cod"))
 }
 assert.ok(find("satici olustur").some(o=>o.id==="seller-create"))
 assert.ok(find("geri al").some(o=>o.id==="release-write"&&o.status==="not-connected"))
 assert.ok(find("talkjs").some(o=>o.status==="not-connected"))
 assert.equal(find("https://invalid arbitrary command").length,0)
 assert.ok(searchPopitryLimitations("marka yönetimi").some(o=>o.title.includes("Marka")))
 assert.ok(searchPopitryLimitations("hakediş").some(o=>o.title.includes("Finansal")))
})
test("current controller preserves every existing operation group and old actions and one read-only layout verification action and one explicit web poster toggle",()=>{
 const expected={
  "site-settings":["saveWebLayout","checkWebLayout","discardWebLayout","saveLogisticsSettings","savePaymentControls","saveSiteControls","reloadSiteControls"],
  theme:["saveUiTheme"],banners:["saveLiveBanner"],sellers:["createSellerAccount","updateAdminUser"],
  stores:["openStoreEditor","saveStoreSettings"],products:["openProductForm","saveLiveProduct","archiveLiveProduct"],
  marketing:["saveLiveCategory","archiveLiveCategory"],reviews:["moderateLiveReview","createLiveCoupon","disableLiveCoupon"],
  orders:["updateLiveOrder","confirmCashOnDeliveryPayment"],aftercare:["updateLiveReturn","updateLiveDispute"],
  security:["toggleStaff","closeEditorSession"],notifications:["sendLiveNotification"],
  ai:["savePopiIntegration","testPopiIntegration","sendPopiMessage"],
  automations:["createAutomation","toggleAutomation","runAutomation","loadAutomationRuns","deleteAutomation"]
 }
 for(const [task,actions] of Object.entries(expected)){
  const start=source.indexOf('<TaskPane id="'+task+'"')
  const body=source.slice(start,source.indexOf("</TaskPane>",start))
  assert.ok(start>=0,task)
  for(const action of actions)assert.ok(body.includes(action),task+" "+action)
 }
 assert.equal((source.match(/\bon(?:Click|Change|DragStart|DragOver|Drop|DragEnd|Load)=/g)||[]).length,207)
 assert.equal((source.match(/id="splash-show-on-web"[^\n]*setSplashShowOnWeb\(event.target.checked\)/g)||[]).length,1)
 assert.match(source,/planSiteControlSave\(base, siteControlDraft, latest\)/)
 assert.match(source,/mayManageRecord\(product\)/)
 assert.match(source,/productReceipt\(result, payload, productEditId\)/)
 assert.match(source,/orderReceipt\(result, id, status\)/)
 assert.match(source,/storeReceipt\(result, storeEditId, payload\)/)
 assert.match(source,/mayManageRecord\(order\)/)
 assert.match(source,/mayManageRecord\(user\)/)
 assert.match(source,/disabled=\{!popiIntegration\?\.enabled/)
})
