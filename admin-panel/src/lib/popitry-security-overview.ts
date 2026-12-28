const securityFields=["totalAuditLogs","blockedIpCount","expiredBlockCount","activeSessions","unusableUnrevokedSessions","securityEvents"] as const
const staffFields=["totalStaff","activeStaff","inactiveStaff","bannedStaff"] as const
const roles=["admin","super_admin","manager","editor","staff","viewer"] as const
type SecurityOverview=Record<typeof securityFields[number],number>&{schemaVersion:1;asOf:string;securityScore:null}
type StaffOverview=Record<typeof staffFields[number],number>&{schemaVersion:1;asOf:string;roleCounts:Record<string,number>}
export type StaffPreviewMember={id:string;name:string;email:string;role:string;status:string;is_active:boolean;is_banned:boolean;effectiveActive:boolean;updatedAt:string|null;canChangeStatus:boolean}
export type StaffPreview={success:true;schemaVersion:1;data:StaffPreviewMember[];pagination:{total:number;page:number;limit:number;totalPages:number};roleCounts:Record<string,number>}
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)
const fail=()=>new Error("Yönetim kayıtları doğrulanamadı.")
const revision=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))
function count(v:unknown):number{if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw fail();return v}
function asOf(v:unknown):string{if(typeof v!=="string"||!Number.isFinite(Date.parse(v)))throw fail();return v}
function roleCounts(v:unknown,total:number):Record<string,number>{
 if(!object(v))throw fail()
 const result:Record<string,number>={}
 for(const [key,n] of Object.entries(v)){if(!roles.some(r=>r===key))throw fail();result[key]=count(n)}
 if(Object.values(result).reduce((a,b)=>a+b,0)!==total)throw fail()
 return result
}
export function readSecurityOverview(response:unknown):SecurityOverview{
 if(!object(response)||!object(response.data)||response.data.schemaVersion!==1||response.data.securityScore!==null)throw fail()
 const row=response.data
 const counts={} as Record<typeof securityFields[number],number>
 for(const field of securityFields)counts[field]=count(row[field])
 return {...counts,schemaVersion:1,asOf:asOf(row.asOf),securityScore:null}
}
export function readStaffOverview(response:unknown):StaffOverview{
 if(!object(response)||response.success!==true||!object(response.data)||response.data.schemaVersion!==1)throw fail()
 const row=response.data,counts={} as Record<typeof staffFields[number],number>
 for(const field of staffFields)counts[field]=count(row[field])
 if(counts.activeStaff+counts.inactiveStaff!==counts.totalStaff||counts.bannedStaff>counts.inactiveStaff)throw fail()
 return {...counts,schemaVersion:1,asOf:asOf(row.asOf),roleCounts:roleCounts(row.roleCounts,counts.totalStaff)}
}
export function readStaffPreview(response:unknown,page=1,limit=100):StaffPreview{
 if(!object(response)||response.success!==true||response.schemaVersion!==1||!Array.isArray(response.data)||!object(response.pagination))throw fail()
 const p=response.pagination,total=count(p.total),totalPages=Math.max(1,Math.ceil(total/limit))
 if(p.page!==page||p.limit!==limit||p.totalPages!==totalPages||response.data.length!==Math.min(limit,Math.max(0,total-(page-1)*limit)))throw fail()
 const seen=new Set<string>()
 const data=response.data.map((r):StaffPreviewMember=>{
  if(!object(r)||typeof r.id!=="string"||!r.id||r.id.length>200||r._id!==r.id||seen.has(r.id)||typeof r.role!=="string"||!roles.some(x=>x===r.role)||typeof r.is_active!=="boolean"||typeof r.is_banned!=="boolean"||typeof r.effectiveActive!=="boolean"||r.effectiveActive&&(!r.is_active||r.is_banned)||typeof r.name!=="string"||typeof r.email!=="string"||typeof r.status!=="string"||typeof r.canChangeStatus!=="boolean"||(r.updatedAt!==null&&!revision(r.updatedAt))||r.canChangeStatus&&(r.role==="super_admin"||r.is_banned||!revision(r.updatedAt)||!(r.status==="active"&&r.is_active||["inactive","frozen"].includes(r.status))))throw fail()
  seen.add(r.id)
  return {id:r.id,name:r.name,email:r.email,role:r.role,status:r.status,is_active:r.is_active,is_banned:r.is_banned,effectiveActive:r.effectiveActive,updatedAt:r.updatedAt,canChangeStatus:r.canChangeStatus}
 })
 return {success:true,schemaVersion:1,data,pagination:{total,page,limit,totalPages},roleCounts:roleCounts(response.roleCounts,total)}
}

export function staffStatusRequest(member:StaffPreviewMember){
 if(!member.canChangeStatus||!revision(member.updatedAt)||member.role==="super_admin"||member.is_banned||
  !(member.status==="active"&&member.is_active||["inactive","frozen"].includes(member.status)))throw fail()
 return {action:member.status==="active"?"freeze" as const:"activate" as const,
  expectedAt:member.updatedAt,expectedStatus:member.status,expectedActive:member.is_active}
}
export function readStaffStatusResult(response:unknown,member:StaffPreviewMember,request:ReturnType<typeof staffStatusRequest>){
 if(!object(response)||response.success!==true||response.schemaVersion!==1||response.action!==request.action||response.count!==1||!Array.isArray(response.data)||response.data.length!==1)throw fail()
 const row=response.data[0]
 if(!object(row)||row.id!==member.id||row.role!==member.role||row.status!==(request.action==="freeze"?"inactive":"active")||
  row.isActive!==(request.action==="activate")||!revision(row.updatedAt)||row.updatedAt===request.expectedAt)throw fail()
 return {id:member.id,status:row.status,isActive:row.isActive,updatedAt:row.updatedAt,
  adminSessionsRevoked:count(row.adminSessionsRevoked),commerceSessionsRevoked:count(row.commerceSessionsRevoked),resetTokensInvalidated:count(row.resetTokensInvalidated)}
}
