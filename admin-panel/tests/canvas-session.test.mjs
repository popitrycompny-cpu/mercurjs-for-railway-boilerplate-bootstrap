import test from "node:test"
import assert from "node:assert/strict"
import { canvasLaunchUrl } from "../src/lib/popitry-canvas-session.ts"

const token = "canvas.session-id." + "a".repeat(43)
test("Canvas launch uses only the canonical origin and fragment, never a query parameter", () => {
  const url = new URL(canvasLaunchUrl({token,expiresIn:1799}))
  assert.equal(url.origin,"https://popitry-canvas-studio.pages.dev")
  assert.equal(url.search,"")
  assert.equal(new URLSearchParams(url.hash.slice(1)).get("token"),token)
})
test("Canvas launch rejects regular admin tokens, bad durations and untrusted URL values", () => {
  for (const session of [{token:"regular-admin-session",expiresIn:1800},{token,expiresIn:1801},{token,expiresIn:0},{token},{token:"https://evil.invalid/#"+token,expiresIn:60}]) {
    assert.throws(() => canvasLaunchUrl(session))
  }
})
