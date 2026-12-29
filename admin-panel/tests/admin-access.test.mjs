import test from "node:test"
import assert from "node:assert/strict"
import {
  adminAccessState,
  MERCURY_READ_DEADLINE_MS,
  classifyAdminLoginError,
  withAdminSessionDeadline,
  withAdminAvailabilityRead,
  MERCURY_UPSTREAM_NOT_READY,
} from "../src/lib/admin-access.ts"

test("only a verified user enters the protected admin", () => {
  assert.equal(adminAccessState({ isPending: false, hasUser: true }), "ready")
  assert.equal(adminAccessState({ isPending: true, hasUser: false }), "checking")
  assert.equal(adminAccessState({ isPending: false, hasUser: false }), "unavailable")
  assert.equal(adminAccessState({ isPending: false, hasUser: true, error: {status: 401} }), "sign-in")
  assert.equal(adminAccessState({ isPending: false, hasUser: true, error: {status: 403} }), "sign-in")
  assert.equal(adminAccessState({ isPending: false, hasUser: true, error: {status: 503} }), "unavailable")
  assert.equal(adminAccessState({ isPending: false, hasUser: false, error: new TypeError("Failed to fetch") }), "unavailable")
})

test("login separates bad credentials from access denied, throttling and server errors", () => {
  assert.equal(classifyAdminLoginError({ status: 401 }), "credentials")
  assert.equal(classifyAdminLoginError({ status: 403 }), "forbidden")
  assert.equal(classifyAdminLoginError({ status: 429 }), "rate-limited")
  assert.equal(classifyAdminLoginError({ status: 422 }), "rejected")
  for (const err of [{ status: 502 }, { status: 503 }, { status: 504 }, new TypeError("Failed to fetch"), new Error("timeout")]) {
    assert.equal(classifyAdminLoginError(err), "unavailable")
  }
})

test("session GET has a deadline and never converts an error into an authenticated response", async () => {
  assert.deepEqual(await withAdminSessionDeadline(Promise.resolve({ user: { id: "test-admin" } }), 100), { user: { id: "test-admin" } })
  const unauthorized = Object.assign(new Error("Unauthorized"), { status: 401 })
  await assert.rejects(withAdminSessionDeadline(Promise.reject(unauthorized), 100), err => err === unauthorized)
  await assert.rejects(withAdminSessionDeadline(new Promise(() => {}), 20), /session check timed out/i)
})

test("a cold-start read stays pending at 120 seconds without authenticating", async (t) => {
  t.mock.timers.enable({apis:["setTimeout"]})
  assert.equal(MERCURY_READ_DEADLINE_MS, 150_000)
  let release
  const original = new Promise(resolve => {release=resolve})
  let settled=false
  const result=withAdminSessionDeadline(original).then(value=>{settled=true;return value})
  t.mock.timers.tick(120_000)
  await Promise.resolve(); await Promise.resolve()
  assert.equal(settled,false)
  release({user:{id:"isolated-admin"}})
  assert.deepEqual(await result,{user:{id:"isolated-admin"}})
})
test("the extended read still rejects by its finite deadline", async (t) => {
  t.mock.timers.enable({apis:["setTimeout"]})
  const result=assert.rejects(withAdminSessionDeadline(new Promise(()=>{})),/session check timed out/i)
  t.mock.timers.tick(MERCURY_READ_DEADLINE_MS)
  await result
})

const starting=()=>Object.assign(new Error(MERCURY_UPSTREAM_NOT_READY),{status:503})
test("explicit Render loading signal permits a bounded read retry, but never authorizes without real response", async () => {
  let count=0
  const result=await withAdminAvailabilityRead(async()=>{
    count++
    if(count<3) throw starting()
    return {user:{id:"verified-fixture"}}
  },undefined,100,1)
  assert.equal(count,3)
  assert.deepEqual(result,{user:{id:"verified-fixture"}})
})
test("cold start retries at most five read attempts and no never-ending polling", async () => {
  let count=0
  await assert.rejects(withAdminAvailabilityRead(async()=>{count++;throw starting()},undefined,100,1),err=>err.message===MERCURY_UPSTREAM_NOT_READY)
  assert.equal(count,5)
})
test("401, 403, 429, generic 503 and malformed/network errors are never retried", async () => {
  for(const err of [Object.assign(starting(),{status:401}),Object.assign(starting(),{status:403}),Object.assign(starting(),{status:429}),Object.assign(new Error("Unavailable"),{status:503}),new SyntaxError("Unexpected token"),new TypeError("Failed to fetch")]){
    let count=0
    await assert.rejects(withAdminAvailabilityRead(async()=>{count++;throw err},undefined,100,1),e=>e===err)
    assert.equal(count,1)
  }
})
test("deadline cancels pending retry delay; no new read after expiration", async () => {
  let count=0
  await assert.rejects(withAdminAvailabilityRead(async()=>{count++;throw starting()},undefined,10,50),/timed out/i)
  await new Promise(resolve=>setTimeout(resolve,65))
  assert.equal(count,1)
})
test("route cancellation ends pending retry and rejects late responses", async () => {
  const controller=new AbortController()
  let count=0
  const p=withAdminAvailabilityRead(async()=>{count++;throw starting()},controller.signal,200,50)
  await new Promise(resolve=>setTimeout(resolve,1));controller.abort()
  await assert.rejects(p,/cancelled/i)
  await new Promise(resolve=>setTimeout(resolve,65))
  assert.equal(count,1)
})
