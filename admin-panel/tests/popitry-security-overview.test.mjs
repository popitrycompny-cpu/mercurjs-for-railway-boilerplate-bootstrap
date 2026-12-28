import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readSecurityOverview,readStaffOverview,readStaffPreview,staffStatusRequest,readStaffStatusResult} from '../src/lib/popitry-security-overview.ts'
const asOf='2026-12-28T03:00:00Z'
const security={data:{schemaVersion:1,asOf,securityScore:null,totalAuditLogs:1200,blockedIpCount:2,expiredBlockCount:1,activeSessions:3,unusableUnrevokedSessions:4,securityEvents:1}}
const staff={success:true,data:{schemaVersion:1,asOf,totalStaff:154,activeStaff:152,inactiveStaff:2,bannedStaff:1,roleCounts:{admin:2,manager:1,staff:151}}}
const member={id:'fixture',_id:'fixture',name:'Fixture Staff',email:'staff@fixture.invalid',role:'staff',status:'active',is_active:true,is_banned:false,effectiveActive:true,updatedAt:'2026-12-28T03:00:00.123456+00:00',canChangeStatus:true,permissions:{private:true},phone:'PRIVATE'}
const page={success:true,schemaVersion:1,data:[member],pagination:{total:101,page:2,limit:100,totalPages:2},roleCounts:{staff:101}}
test('security overview uses exact observed counts and no synthetic score',()=>{const r=readSecurityOverview(security);assert.equal(r.totalAuditLogs,1200);assert.equal(r.unusableUnrevokedSessions,4);assert.equal(r.securityScore,null);for(const patch of [{schemaVersion:undefined},{securityScore:99},{activeSessions:null},{blockedIpCount:-1}])assert.throws(()=>readSecurityOverview({data:{...security.data,...patch}}));assert.throws(()=>readSecurityOverview({data:null}))})
test('staff summary is complete independently of 100-record preview; invalid totals refused',()=>{const r=readStaffOverview(staff);assert.equal(r.totalStaff,154);assert.equal(r.activeStaff,152);assert.equal(r.roleCounts.staff,151);assert.throws(()=>readStaffOverview({success:true,data:{...staff.data,activeStaff:100}}));assert.throws(()=>readStaffOverview({success:true,data:{...staff.data,roleCounts:{staff:100}}}))})
test('staff preview requires version, exact page and roles, strips irrelevant private fields',()=>{const r=readStaffPreview(page,2,100);assert.equal(r.pagination.total,101);assert.equal(r.data[0].phone,undefined);assert.equal(r.data[0].permissions,undefined);assert.throws(()=>readStaffPreview({...page,schemaVersion:undefined},2,100));assert.throws(()=>readStaffPreview({...page,data:[]},2,100));assert.throws(()=>readStaffPreview({...page,roleCounts:{staff:1}},2,100));assert.throws(()=>readStaffPreview({...page,data:[{...member,is_banned:true}]},2,100))})
test('Mercury security/team uses current session, exact independent totals and no fake zero',()=>{const s=readFileSync(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8');assert.ok(s.includes('readSecurityOverview(await plusAdminRequest(session'));assert.ok(s.includes('readStaffOverview(await plusAdminRequest(session'));assert.ok(s.includes('readStaffPreview(await plusAdminRequest(session'));assert.ok(s.includes('!securityError && securityStats'));assert.ok(s.includes('!staffOverviewError&&staffOverview'));assert.ok(!s.includes('team?.data.filter((item) => item.is_active'));assert.ok(s.includes('Aktif giriş kilidi penceresi'));assert.ok(s.includes('Son 5 ekip kaydı (önizleme)'))})

test('staff status action requires verified capability and retains exact microsecond timestamp',()=>{
 const observed=readStaffPreview(page,2,100).data[0],request=staffStatusRequest(observed)
 assert.deepEqual(request,{action:'freeze',expectedAt:member.updatedAt,expectedStatus:'active',expectedActive:true})
 assert.throws(()=>staffStatusRequest({...observed,canChangeStatus:false}))
 assert.throws(()=>staffStatusRequest({...observed,updatedAt:null}))
 assert.throws(()=>staffStatusRequest({...observed,role:'super_admin'}))
 const frozen={...observed,status:'inactive',is_active:false,effectiveActive:false}
 assert.equal(staffStatusRequest(frozen).action,'activate')
})
test('staff status response is checked against requested target and persisted new state',()=>{
 const observed=readStaffPreview(page,2,100).data[0],request=staffStatusRequest(observed)
 const row={id:observed.id,role:'staff',status:'inactive',isActive:false,updatedAt:'2026-12-28T03:00:00.123457+00:00',adminSessionsRevoked:1,commerceSessionsRevoked:0,resetTokensInvalidated:1}
 const response={success:true,schemaVersion:1,action:'freeze',count:1,data:[row]}
 assert.equal(readStaffStatusResult(response,observed,request).adminSessionsRevoked,1)
 for(const patch of [{id:'wrong'},{status:'active'},{updatedAt:request.expectedAt},{adminSessionsRevoked:null}])assert.throws(()=>readStaffStatusResult({...response,data:[{...row,...patch}]},observed,request))
 const s=readFileSync(new URL('../src/routes/popitry/popitry.tsx',import.meta.url),'utf8')
 assert.match(s,/plusAdminRequest\(session,\s*`\/api\/admin-v2\/staff/);assert.match(s,/"POST", mutation,/);assert.match(s,/readStaffStatusResult\(response,member,mutation\)/);assert.match(s,/disabled=\{!member.canChangeStatus/)
})
