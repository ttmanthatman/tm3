import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerAndroidAssets } from "./android.js";

test("Android manifest supports existing APKs, conditional probes and a stable deployment snapshot", async t => {
  const root = mkdtempSync(join(tmpdir(), "android-web-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const file = join(root, "android-assets.json");
  const release = {
    format: 2, version: "2.24.4", build: "a".repeat(64), settingsMenu: true,
    files: { "index.html": {}, "chat-startup.js": {} }, publicFiles: { "manifest.json": {} }
  };
  writeFileSync(file, JSON.stringify(release));
  const app = Fastify();
  t.after(() => app.close());
  registerAndroidAssets(app, file, release.version);
  writeFileSync(file, JSON.stringify({ ...release, build: "b".repeat(64) }));
  const url = "/api/android/assets";
  const legacy = await app.inject(url);
  assert.equal(legacy.statusCode, 200);
  assert.equal(legacy.headers["cache-control"], "no-store");
  assert.deepEqual(legacy.json(), release);
  const same = await app.inject(url + "?current=" + release.build);
  assert.equal(same.statusCode, 204);
  assert.equal(same.body, "");
  assert.equal((await app.inject(url + "?current=" + "c".repeat(64))).json().build, release.build);
  for (const data of ["invalid", JSON.stringify(release), JSON.stringify({ ...release, settingsMenu: false })]) {
    const other = Fastify();
    t.after(() => other.close());
    writeFileSync(file, data);
    registerAndroidAssets(other, file, data === JSON.stringify(release) ? "2.20.2" : release.version);
    assert.equal((await other.inject(url)).statusCode, 404);
  }
});
