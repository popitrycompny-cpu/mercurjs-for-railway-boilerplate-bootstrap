import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {POPITRY_WORKSPACES,popitryWorkspaceForHash} from "../src/lib/popitry-admin-workspaces.ts"

const source = readFileSync(new URL("../src/routes/popitry/popitry.tsx",import.meta.url),"utf8")
test("each existing direct link reaches its new simple workspace",()=>{
 const expected={"#overview":"overview","#site-settings":"site","#web-widget-editor":"site","#products":"catalog","#orders":"orders","#sellers":"catalog","#marketing":"catalog","#finance":"orders","#ai":"system","#apps":"system","#develop":"develop"}
 for (const [hash,id] of Object.entries(expected)) assert.equal(popitryWorkspaceForHash(hash),id)
 for (const hash of ["","#__proto__","#unknown","#constructor","#https://outside.invalid"]) assert.equal(popitryWorkspaceForHash(hash),"overview")
 assert.equal(new Set(POPITRY_WORKSPACES.map(p=>p.id)).size,6)
})
test("each workspace remains mounted with one visible pane and responsive navigation",()=>{
 assert.match(source,/hidden=\{id !== active\}/)
 assert.match(source,/id === active \? "flex min-w-0 flex-col gap-y-4" : "hidden"/)
 assert.match(source,/grid grid-cols-2 gap-2[^"]+md:grid-cols-3 xl:grid-cols-6/)
 for(const p of POPITRY_WORKSPACES) assert.equal((source.match(new RegExp('<WorkspacePane id="'+p.id+'"',"g"))||[]).length,1)
 assert.match(source,/aria-current=\{activeWorkspace === item.id/)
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
