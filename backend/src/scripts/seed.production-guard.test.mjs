import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./seed.ts", import.meta.url), "utf8");
const config = readFileSync(new URL("../../medusa-config.ts", import.meta.url), "utf8");
const healthRoute = readFileSync(new URL("../../api/health/route.ts", import.meta.url), "utf8");

test("Mercury sample seed is blocked on Render and in production by default", () => {
  assert.match(source, /process\.env\.RENDER_SERVICE_ID/);
  assert.match(source, /process\.env\.RENDER_EXTERNAL_URL/);
  assert.match(source, /process\.env\.NODE_ENV === "production"/);
  assert.match(source, /ALLOW_MERCUR_SAMPLE_SEED !== "true"/);
  assert.match(source, /Refusing to seed Mercury sample\/demo catalog/);
});

test("Hosted Mercury API requires Redis and warns about ephemeral local storage", () => {
  assert.match(config, /RENDER_SERVICE_ID/);
  assert.match(config, /REDIS_URL is required on the hosted Mercury API/);
  assert.match(config, /NODE_ENV is not production on Render/);
  assert.match(config, /local file storage is ephemeral on Render/);
});

test("Mercury API health endpoint allows only configured Admin origins", () => {
  assert.match(healthRoute, /process\.env\.ADMIN_CORS/);
  assert.match(healthRoute, /Access-Control-Allow-Origin/);
  assert.match(healthRoute, /Vary/);
  assert.doesNotMatch(healthRoute, /Access-Control-Allow-Origin.*\*/);
});
