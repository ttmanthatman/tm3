import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";

test("Android export includes lazy chunks and themes but no service worker, maps or private paths", t => {
  const cwd = mkdtempSync(join(tmpdir(), "web-assets-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const root = join(cwd, "dist/client");
  for (const dir of ["assets", "themes/winter", "images", "bottles", "uploads"]) mkdirSync(join(root, dir), { recursive: true });
  const put = (name: string, data = "one") => writeFileSync(join(root, name), data);
  const build = () => spawnSync(process.execPath, [resolve("scripts/android-assets.mjs")], { cwd, encoding: "utf8" });
  const manifest = () => JSON.parse(readFileSync(join(root, "android-assets.json"), "utf8"));
  writeFileSync(join(cwd, "package.json"), '{"version":"2.24.4"}');
  put("index.html", '<script src="/chat-startup.js?v=2"></script><script src="/assets/app.js"></script>');
  for (const name of ["chat-startup.js", "assets/app.js", "assets/reader.mjs", "assets/source.js.map", "manifest.json",
    "images/icon.png", "themes/winter/star.webp", "bottles/one.svg", "uploads/private.png", "sw.js"]) put(name);
  assert.equal(build().status, 0);
  const first = manifest();
  assert.equal(first.version, "2.24.4");
  assert.deepEqual(Object.keys(first.files).sort(), ["assets/app.js", "assets/reader.mjs", "chat-startup.js", "index.html"]);
  assert.deepEqual(Object.keys(first.publicFiles).sort(), ["bottles/one.svg", "images/icon.png", "manifest.json", "themes/winter/star.webp"]);
  assert.equal(first.files["assets/reader.mjs"].sha256, createHash("sha256").update("one").digest("hex"));
  assert.equal(build().status, 0);
  assert.equal(manifest().build, first.build);
  put("themes/winter/star.webp", "two");
  assert.equal(build().status, 0);
  assert.notEqual(manifest().build, first.build);
  rmSync(join(root, "assets/app.js"));
  assert.notEqual(build().status, 0);
});
