import test from "node:test"
import assert from "node:assert/strict"
import { visibleRecords, isTestRecord, mayManageRecord } from "../src/lib/production-records.ts"

test("explicitly tagged test records are hidden by default, never manageable", () => {
  for (const kind of ["product", "store", "review", "order", "user"]) {
    const genuine = { id: "real", status: "active" }
    const example = { id: "sample", status: "active", isDemo: true }
    assert.deepEqual(visibleRecords([genuine, example], kind, false), [genuine])
    assert.deepEqual(visibleRecords([genuine, example], kind, true), [genuine, example])
    assert.equal(isTestRecord(example), true)
    assert.equal(mayManageRecord(example), false)
    assert.equal(mayManageRecord(genuine), true)
  }
})

test("real archived records remain manageable when requested", () => {
  for (const [kind, statuses] of [["product", ["inactive", "archived", "draft"]], ["store", ["inactive", "archived", "rejected"]], ["review", ["rejected", "hidden"]]]) {
    const records = statuses.map(status => ({ status, id: status }))
    assert.deepEqual(visibleRecords(records, kind, false), [])
    assert.deepEqual(visibleRecords(records, kind, true), records)
    assert.ok(records.every(mayManageRecord))
  }
})

test("no heuristic based on name and no hiding genuine operational records", () => {
  const sampleName = { name: "Örnek mağaza", status: "active" }
  assert.deepEqual(visibleRecords([sampleName], "store", false), [sampleName])
  assert.equal(isTestRecord(sampleName), false)
  for (const [kind, record] of [["store", {status:"pending"}], ["review", {status:"pending"}], ["user", {status:"banned", isActive:false}], ["order", {status:"cancelled"}]]) {
    assert.deepEqual(visibleRecords([record], kind, false), [record])
  }
})
