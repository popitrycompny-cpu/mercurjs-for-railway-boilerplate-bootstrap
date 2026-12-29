// Review-only, unmounted contract. This file is not a Pages Function or a browser bundle.
// trustedClientIp must be supplied by a separately verified hosting adapter, never from request body/headers.
const PREFIX='/api/popitry-workspace', S='__Secure-popitry-workspace-session', C='__Secure-popitry-workspace-challenge';
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const roles=new Set(['super_admin','admin']);
const ROUTES=new Map([['/auth/login','POST'],['/auth/login/2fa','POST'],['/auth/me','GET'],['/auth/logout','POST'],['/dashboard','GET']]);
const cookie=(name,value,age)=>name+'='+value+'; Path='+PREFIX+'; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';
const clear=name=>cookie(name,'',0);
function reply(status,data,cookies=[]){
  const headers=new Headers({'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  for(const value of cookies)headers.append('set-cookie',value);
  return new Response(JSON.stringify(data),{status,headers});
}
const reject=(status,cookies=[])=>reply(status,{error:status===401?'Oturum gerekli':status===403?'Yönetici yetkisi gerekli':status===503?'Yönetim hizmeti doğrulanamadı':'Geçersiz veya kapalı işlem'},cookies);
function configOK(c,url){
  if(c?.enabled!==true||c.origin!==url.origin||url.protocol!=='https:')return false;
  try{
    const u=new URL(c.upstream);
    return /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/adminium-api$/.test(c.upstream)&&u.protocol==='https:';
  }catch{return false}
}
function readCookie(request,name){
  const matches=(request.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
  if(matches.length>1)throw new Error('duplicate cookie');
  const value=matches[0]?.slice(name.length+1);
  if(value!==undefined&&!TOKEN.test(value))throw new Error('malformed cookie');
  return value;
}
function trustedIP(value){
  if(typeof value!=='string'||value.length<2||value.length>45)return false;
  if(value.includes(':'))try{return new URL('http://['+value+']/').hostname.startsWith('[')}catch{return false}
  const parts=value.split('.');
  return parts.length===4&&parts.every(p=>/^\d{1,3}$/.test(p)&&Number(p)<=255);
}
function eligible(u){
  return u&&typeof u.id==='string'&&u.id.length>0&&u.id.length<=128&&
    roles.has(u.role)&&u.isActive===true&&u.isBanned===false&&
    typeof u.status==='string'&&u.status.toLowerCase()==='active';
}
const safeUser=u=>({id:u.id,role:u.role,name:typeof u.name==='string'?u.name.slice(0,200):''});
async function limitedJson(response,limit=16384){
  if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||!response.body)throw new Error('not json');
  const reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,body='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit)throw new Error('body too large');body+=decoder.decode(value,{stream:true});}body+=decoder.decode();return JSON.parse(body)}
  finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
}
function hasExactKeys(body,keys){return body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===keys.length&&keys.every(x=>Object.hasOwn(body,x))}
export async function workspaceSession(request,config,{fetcher=fetch,trustedClientIp}={}){
  const url=new URL(request.url), path=url.pathname.slice(PREFIX.length);
  if(!configOK(config,url)||!url.pathname.startsWith(PREFIX+'/')||url.search||!ROUTES.has(path))return reject(404);
  if(ROUTES.get(path)!==request.method)return reject(405);
  const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if((origin&&origin!==url.origin)||(site&&site!=='same-origin')||
    (request.method==='POST'&&(origin!==url.origin||request.headers.get('x-popitry-workspace')!=='1')))return reject(403);
  if(request.headers.has('authorization'))return reject(400);
  let session,challenge;
  try{session=readCookie(request,S);challenge=readCookie(request,C)}catch{return reject(400)}
  let body;
  if(request.method==='POST'){
    try{body=await limitedJson(request,4096)}catch{return reject(400)}
  }
  // Do not use browser-supplied forwarding headers. Real adapter provenance and
  // Supabase ingress precedence MUST be staged before mounting this contract.
  if(!trustedIP(trustedClientIp))return reject(503);
  const call=async(endpoint,{method='GET',token,data,limit=32768}={})=>{
    const headers=new Headers({accept:'application/json','x-real-ip':trustedClientIp});
    if(token)headers.set('authorization','Bearer '+token);
    if(data!==undefined)headers.set('content-type','application/json');
    const control=new AbortController();const timer=setTimeout(()=>control.abort(),8000);
    try{
      const response=await fetcher(config.upstream+endpoint,{method,headers,redirect:'error',signal:control.signal,...(data!==undefined?{body:JSON.stringify(data)}:{})});
      if(!response.ok){await response.body?.cancel().catch(()=>undefined);return {status:response.status}}
      return {status:response.status,data:await limitedJson(response,limit)};
    }finally{clearTimeout(timer)}
  };
  const me=token=>call('/api/auth/me',{token});
  const confirm=async token=>{const m=await me(token);return m.status===200&&eligible(m.data?.user)?{status:200,user:m.data.user}:{status:m.status===200?403:m.status===401||m.status===403?m.status:503}};
  const revoke=async token=>{const r=await call('/api/auth/logout',{method:'POST',token,data:{}});if(r.status!==200||r.data?.ok!==true)return false;return (await me(token)).status===401};
  try{
    if(path==='/auth/login'||path==='/auth/login/2fa'){
      if(session)return reject(409);
      const is2fa=path.endsWith('/2fa');
      if(is2fa){
        if(!hasExactKeys(body,['code'])||typeof body.code!=='string'||!/^\d{6}$/.test(body.code))return reject(400);
        if(!challenge)return reject(401);
      }else if(!hasExactKeys(body,['email','password'])||typeof body.email!=='string'||!body.email.trim()||body.email.length>254||typeof body.password!=='string'||!body.password||body.password.length>256)return reject(400);
      const auth=await call(is2fa?'/api/auth/login/2fa':'/api/auth/login',{method:'POST',data:is2fa?{tempToken:challenge,code:body.code}:{email:body.email,password:body.password,scope:'admin'}});
      if(auth.status!==200)return reject([400,401,403,429].includes(auth.status)?auth.status:503);
      if(!is2fa&&auth.data?.requires2FA===true&&TOKEN.test(auth.data.tempToken??'')&&!auth.data.token){
        return reply(200,{requires2FA:true},[clear(S),cookie(C,auth.data.tempToken,300)]);
      }
      const token=auth.data?.token;
      if(auth.data?.requires2FA===true||typeof token!=='string'||!TOKEN.test(token)||!Number.isFinite(auth.data?.expiresIn)||auth.data.expiresIn<1)return reject(503,[clear(C)]);
      const verified=await confirm(token);
      if(verified.status!==200){await revoke(token).catch(()=>false);return reject(verified.status,[clear(S),clear(C)])}
      return reply(200,{user:safeUser(verified.user)},[clear(C),cookie(S,token,Math.min(3600,Math.floor(auth.data.expiresIn)))]);
    }
    if(path==='/auth/logout'){
      if(!hasExactKeys(body,[]))return reject(400);
      if(!session)return reply(200,{ok:true},[clear(C),clear(S)]);
      if(!(await revoke(session)))return reject(503); // preserve cookie to permit retry
      return reply(200,{ok:true},[clear(C),clear(S)]);
    }
    if(!session)return reject(401);
    const verified=await confirm(session);
    if(verified.status!==200)return reject(verified.status,verified.status===401||verified.status===403?[clear(S)]:[]);
    if(path==='/auth/me')return reply(200,{user:safeUser(verified.user)});
    const dashboard=await call('/api/dashboard/stats',{token:session,limit:262144});
    if(dashboard.status!==200)return reject(dashboard.status===401||dashboard.status===403?dashboard.status:503);
    const stats={};
    for(const key of ['totalProducts','totalOrders','totalStores','pendingOrders']){
      const n=dashboard.data?.stats?.[key];
      if(!Number.isSafeInteger(n)||n<0||n>1000)return reject(503);
      stats[key]=n;
    }
    return reply(200,{stats,scope:'bounded_snapshot_not_global_totals',rowLimit:1000});
  }catch{return reject(503)}
}
