// Review-only pure policy for a future executor. Never performs provider writes.
const TARGETS = Object.freeze({store:'main',commerce:'main',admin:'master'})
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x)
export function inspectReleaseGate(input, verified, now=Date.now()) {
  if(!Object.hasOwn(TARGETS,input?.repo)||TARGETS[input.repo]!==input.baseBranch) return 'unknown-target'
  if(!['staging','production'].includes(input.environment)||input.environment!==verified?.environment) return 'unknown-environment'
  if(!Number.isSafeInteger(input.pr)||input.pr<1||!sha(input.headSha)||!sha(input.baseSha)) return 'invalid-release-identity'
  if(verified.credentialsScoped!==true||verified.actorCapability!=='release-manager'||verified.sessionFresh!==true||verified.csrfVerified!==true) return 'access-not-verified'
  if(verified.pr!==input.pr||verified.repo!==input.repo||verified.baseBranch!==input.baseBranch||verified.headSha!==input.headSha||verified.baseSha!==input.baseSha||verified.mergeable!==true||verified.prOpen!==true) return 'stale-pr'
  if(!Array.isArray(verified.requiredChecks)||!verified.requiredChecks.length||!Array.isArray(verified.checks)||!verified.requiredChecks.every(name=>verified.checks.filter(x=>x.name===name&&x.headSha===input.headSha).length===1&&verified.checks.some(x=>x.name===name&&x.headSha===input.headSha&&x.conclusion==='success'))) return 'checks-not-passed'
  const a=verified.approval
  if(!a||a.repo!==input.repo||a.pr!==input.pr||a.headSha!==input.headSha||a.baseSha!==input.baseSha||a.environment!==input.environment||typeof a.approverId!=='string'||!a.approverId||!Number.isFinite(a.expiresAt)||a.expiresAt<=now||a.expiresAt>now+300000) return 'approval-not-valid'
  if(typeof verified.previousDeploymentId!=='string'||!verified.previousDeploymentId||verified.previousDeploymentId!==input.previousDeploymentId||verified.rollbackVerified!==true) return 'rollback-not-verified'
  if(typeof input.idempotencyKey!=='string'||!/^[-a-zA-Z0-9_]{16,128}$/.test(input.idempotencyKey)||verified.atomicAuditReady!==true) return 'audit-not-ready'
  return 'review-ready-no-executor'
}
