import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspectReleaseGate} from '../release-control/release-policy.mjs'
const now=1_000_000
const input={repo:'store',baseBranch:'main',environment:'staging',pr:9,headSha:'a'.repeat(40),baseSha:'b'.repeat(40),previousDeploymentId:'known-good',idempotencyKey:'review-operation-00001'}
const verified={...input,credentialsScoped:true,actorCapability:'release-manager',sessionFresh:true,csrfVerified:true,mergeable:true,prOpen:true,requiredChecks:['build'],checks:[{name:'build',headSha:input.headSha,conclusion:'success'}],approval:{...input,approverId:'operator',expiresAt:now+60_000},rollbackVerified:true,atomicAuditReady:true}
test('valid data is review-ready only, never execution',()=>assert.equal(inspectReleaseGate(input,verified,now),'review-ready-no-executor'))
test('rejects stale exact identities, unsafe roles and missing checks',()=>{
 for(const [patch,expected] of [[{actorCapability:'admin'},'access-not-verified'],[{headSha:'c'.repeat(40)},'stale-pr'],[{checks:[]},'checks-not-passed'],[{checks:[{name:'build',headSha:input.headSha,conclusion:'skipped'}]},'checks-not-passed'],[{approval:{...verified.approval,expiresAt:now}},'approval-not-valid'],[{rollbackVerified:false},'rollback-not-verified'],[{atomicAuditReady:false},'audit-not-ready']]) assert.equal(inspectReleaseGate(input,{...verified,...patch},now),expected)
 assert.equal(inspectReleaseGate({...input,repo:'../../arbitrary'},verified,now),'unknown-target')
})
