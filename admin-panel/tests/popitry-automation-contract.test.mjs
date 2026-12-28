import test from "node:test"
import assert from "node:assert/strict"
import { AUTOMATION_DELIVERY_EVIDENCE, AUTOMATION_TRIGGER_LABELS, automationTriggerLabel, supportsAutomaticNotification, readAutomationRows, readAutomationFlows, readAutomationRuns, summarizeAutomationRegistry, describeManualAutomationResult } from "../src/lib/popitry-automation-contract.ts"

test("automatic scope matches real Commerce creation and Mercury Admin status events", () => {
  assert.equal(Object.keys(AUTOMATION_TRIGGER_LABELS).length, 7)
  assert.match(automationTriggerLabel("order.created"), /Commerce API/)
  for (const trigger of Object.keys(AUTOMATION_TRIGGER_LABELS).filter(x => x !== "order.created")) {
    assert.match(automationTriggerLabel(trigger), /Mercury Admin/)
  }
  for (const trigger of ["seller.order.status", "payment.paid", "refund.succeeded", "inventory.low", "price.changed", "seller.approved", "__proto__"]) {
    assert.equal(automationTriggerLabel(trigger), null)
    assert.equal(supportsAutomaticNotification({trigger,action:"notify_admin",isActive:true}), false)
  }
  assert.equal(supportsAutomaticNotification({trigger:"order.created",action:"send.email",isActive:true}), false)
})
test("configuration counts are not execution counts and unknown active settings remain distinct", () => {
  assert.deepEqual(summarizeAutomationRegistry([]), {configured:0, enabled:0, enabledWired:0})
  assert.deepEqual(summarizeAutomationRegistry([
    {trigger:"order.created",action:"notify_admin",isActive:true},
    {trigger:"refund.succeeded",action:"notify_admin",isActive:true},
    {trigger:"order.status.shipped",action:"notify_admin",isActive:false},
  ]), {configured:3, enabled:2, enabledWired:1})
})
test("unreadable registry or run history cannot be presented as real empty data", () => {
  for (const response of [null, {}, "html", {success:false,data:[]}, {success:true,data:null}, {success:true,data:[null]}, {success:true,data:[{}]}]) {
    assert.throws(() => readAutomationRows(response))
  }
  assert.deepEqual(readAutomationRows({success:true,data:[]}), [])
  assert.deepEqual(readAutomationRows({success:true,data:[{id:"fixture"}]}), [{id:"fixture"}])
})
test("manual run distinguishes reported zero notifications, actual count, skipped, failed and unknown", () => {
  const result = n => ({success:true,data:{status:"success",output:{notifiedAdmins:n}}})
  assert.match(describeManualAutomationResult(result(0)), /alıcı yok.*0 bildirim/)
  assert.match(describeManualAutomationResult(result(2)), /2 yönetici bildirimi/)
  assert.match(describeManualAutomationResult({success:false,data:{status:"skipped"}}), /çalıştırılmadı/)
  assert.match(describeManualAutomationResult({success:false,data:{status:"failed",error:"fixture"}}), /başarısız.*fixture/)
  assert.match(describeManualAutomationResult(result(undefined)), /doğrulanamadı/)
  assert.match(describeManualAutomationResult(result(-1)), /doğrulanamadı/)
})
test("registry and history require actual API record shapes", () => {
  assert.throws(() => readAutomationFlows({success:true,data:[{id:"fixture"}]}))
  assert.throws(() => readAutomationRuns({success:true,data:[{id:"fixture"}]}))
  const flow={id:"fixture",name:"fixture",trigger:"order.created",action:"notify_admin",isActive:true,executionCount:0}
  assert.deepEqual(readAutomationFlows({success:true,data:[flow]}), [flow])
  const run={id:"run-fixture",trigger:"order.created",status:"failed",started_at:"2026-12-27T10:00:00Z"}
  assert.deepEqual(readAutomationRuns({success:true,data:[run]}),[run])
})

test("enabled workflow rows and successful manual records never claim durable delivery",()=>{
  assert.match(AUTOMATION_DELIVERY_EVIDENCE.label,/doğrulanmadı/)
  assert.match(AUTOMATION_DELIVERY_EVIDENCE.detail,/yeniden başlatma sonrası teslimatı kanıtlamaz/)
  const success=describeManualAutomationResult({success:true,data:{status:"success",output:{notifiedAdmins:2}}})
  assert.match(success,/2 yönetici bildirimi kaydedildi/)
  assert.match(success,/kalıcı teslimat doğrulanmadı/)
})
