// Review-only staging contract. This module is not imported by the running panel.
const root = 'https://nzgghluxbfxcvzbfwjfk.supabase.co/functions/v1/adminium-api'
export const protectedReads = [
  '/api/auth/me','/api/dashboard/stats','/api/analytics/summary','/api/settings',
  '/api/ui/theme','/api/products','/api/orders','/api/stores','/api/categories',
  '/api/banners','/api/reviews','/api/coupons','/api/notifications','/api/returns',
  '/api/disputes','/api/finance/summary','/api/security/stats',
  '/api/admin/users','/api/admin-v2/staff','/api/admin-v2/integrations',
  '/api/admin-v2/automations','/api/media/assets','/api/flutter-canvas'
]
const adminRoles = new Set(['super_admin','admin','manager','staff','editor','viewer'])
// The owner/actor was independently established by the EXISTING staging access
// process; callers may not infer identity/role from email or swap tokens.
// This is a contract evaluator only: it grants no access and issues no token.
export function validateIdentity(payload, expected) {
  const user = payload?.user
  if (!expected?.id || !adminRoles.has(expected.role) || !user ||
      user.id !== expected.id || user.role !== expected.role ||
      user.status !== 'active' || user.isActive !== true ||
      user.isBanned !== false) throw Error('staging identity not verified')
  return {id:user.id,role:user.role}
}
export async function readStaging(route, {fetcher=fetch, token, signal}={}) {
  if (!protectedReads.includes(route) && route !== '/health') throw Error('unmapped route')
  // No query, request body, user-controlled hostname, or native route translation.
  // No redirects or transport fallback, so credentials stay on this exact host.
  const headers = {accept:'application/json'}
  if (token) headers.authorization = 'Bearer '+token
  const response = await fetcher(root+route, {
    method:'GET', headers, redirect:'error', cache:'no-store', signal
  })
  if (response.status===401 || response.status===403) return {status:response.status}
  if (!response.ok) throw Error('staging API unavailable: '+response.status)
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('non-JSON upstream')
  return {status:response.status, data:await response.json()}
}
export async function verifyStagingIdentity(expected, opts) {
  const r = await readStaging('/api/auth/me',opts)
  if (r.status !== 200) throw Error('staging session rejected')
  return validateIdentity(r.data, expected)
}
