import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./seed.ts", import.meta.url), "utf8");

test("Mercury sample seed is blocked on Render and in production by default", () => {
  assert.match(source, /process\.env\.RENDER_SERVICE_ID/);
  assert.match(source, /process\.env\.RENDER_EXTERNAL_URL/);
  assert.match(source, /process\.env\.NODE_ENV === "production"/);
  assert.match(source, /ALLOW_MERCUR_SAMPLE_SEED !== "true"/);
  assert.match(source, /Refusing to seed Mercury sample\/demo catalog/);
});
