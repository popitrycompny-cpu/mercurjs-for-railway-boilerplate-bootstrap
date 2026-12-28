import test from "node:test"
import assert from "node:assert/strict"
import {
  adminAccessState,
  MERCURY_READ_DEADLINE_MS,
  classifyAdminLoginError,
  withAdminSessionDeadline,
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

test("a cold-start read stays pending past the previous 30 seconds without authenticating", async (t) => {
  t.mock.timers.enable({apis:["setTimeout"]})
  assert.equal(MERCURY_READ_DEADLINE_MS, 75_000)
  let release
  const original = new Promise(resolve => {release=resolve})
  let settled=false
  const result=withAdminSessionDeadline(original).then(value=>{settled=true;return value})
  t.mock.timers.tick(31_000)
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
