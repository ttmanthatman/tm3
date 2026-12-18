import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import JSZip from "jszip";
import sharp from "sharp";
import { bundledThemes, installTheme, InvalidTheme, readThemeResources } from "../services/themePacks.js";
import { registerThemePackRoutes } from "./themePacks.js";
import { cleanCustomThemes } from "./appearance.js";

async function zip(manifest: unknown, images: Record<string, Buffer> = {}) {
  const archive = new JSZip();
  archive.file("theme.json", JSON.stringify(manifest));
  for (const [name, data] of Object.entries(images)) archive.file(name, data, { createFolders: false });
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

const manifest = { version: 1, name: "春日", id: "spring", palette: { accent: "#112233" } };
const landscape = { image: "park.png", width: 16, height: 8 };
const png = () => sharp({ create: { width: 16, height: 8, channels: 4, background: "#ffffff" } }).png().toBuffer();

test("admin imports a portable skin and only sanitized assets can be served", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "theme-pack-"));
  const app = Fastify();
  t.after(async () => { await app.close(); await fs.rm(directory, { recursive: true, force: true }); });
  await app.register(multipart);
  registerThemePackRoutes(app, async (request, reply) => {
    if (!request.headers.authorization) return reply.code(403).send();
  }, directory);
  const upload = (bytes: Buffer, admin = true) => app.inject({
    method: "POST", url: "/api/admin/theme-packs",
    headers: { "content-type": "multipart/form-data; boundary=theme", ...(admin ? { authorization: "admin" } : {}) },
    payload: Buffer.concat([Buffer.from('--theme\r\nContent-Disposition: form-data; name="file"; filename="skin.zip"\r\nContent-Type: application/zip\r\n\r\n'), bytes, Buffer.from("\r\n--theme--\r\n")])
  });
  const bytes = await zip({ ...manifest, resources: { landscape, bubble: { radius: 13 }, caps: ["park.png"] } }, { "park.png": await png() });
  assert.equal((await upload(bytes, false)).statusCode, 403);
  assert.equal((await upload(Buffer.from("bad"))).statusCode, 400);
  const result = await upload(bytes);
  assert.equal(result.statusCode, 200, result.body);
  const { theme } = result.json();
  assert.equal(theme.wallpaper, "package");
  assert.equal(theme.palette.accent, "#112233");
  assert.equal(theme.id, "spring");
  assert.deepEqual((await upload(bytes)).json().theme, theme);
  assert.deepEqual(await fs.readdir(directory), [theme.pack]);
  const [saved] = cleanCustomThemes([{ ...theme, resources: { cover: "https://invalid.test" } }]);
  assert.equal(saved.resources, undefined);
  assert.deepEqual(await readThemeResources(saved.pack!, directory), theme.resources);
  const asset = await app.inject({ url: theme.resources.landscape.image });
  assert.equal(asset.statusCode, 200);
  assert.equal(asset.headers["content-type"], "image/png");
  assert.equal((await sharp(asset.rawPayload).metadata()).width, 16);
  for (const name of ["resources.json", "missing.png", "x%2Fpark.png"]) {
    assert.equal((await app.inject({ url: `/api/theme-assets/${theme.pack}/${name}` })).statusCode, 404);
  }
});

test("reject invalid theme data and archive contents before writing anything", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "theme-pack-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const image = await png();
  const art = { ...manifest, resources: { landscape } };
  for (const archive of [
    zip({ ...manifest, version: 2 }), zip({ ...manifest, script: "alert()" }),
    zip({ ...manifest, palette: { text: "url(x)" } }),
    zip({ ...manifest, resources: { cover: "https://example.org/x.jpg" } }),
    zip({ ...manifest, resources: { bubble: { radius: 500 } } }),
    zip({ ...manifest, resources: { landscape: { ...landscape, layers: [{ ...landscape, x: 1, y: 1, motion: "unknown" }] } } }, { "park.png": image }),
    zip(art), zip(art, { "../park.png": image }), zip(art, { "park.png": Buffer.from("<svg/>") }),
    zip(art, { "park.png": image, "code.js": Buffer.from("code") }),
    zip({ ...manifest, resources: { landscape: { ...landscape, width: 100 } } }, { "park.png": image }),
    zip({ ...manifest, name: "x".repeat(100_000) })
  ]) await assert.rejects(installTheme(await archive, directory), InvalidTheme);
  assert.deepEqual(await fs.readdir(directory), []);
});

test("all bundled theme directories can be uploaded verbatim without replacing reserved IDs", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "theme-pack-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  for (const theme of bundledThemes) {
    const dir = path.join("public/themes", theme.pack!);
    const archive = new JSZip();
    for (const name of await fs.readdir(dir)) archive.file(name, await fs.readFile(path.join(dir, name)));
    const imported = await installTheme(await archive.generateAsync({ type: "nodebuffer" }), directory);
    assert.notEqual(imported.id, theme.id);
    assert.deepEqual(imported.palette, theme.palette);
    assert.deepEqual(imported.resources?.landscape?.clocks, theme.resources?.landscape?.clocks);
    assert.equal(imported.resources?.caps?.length, theme.resources?.caps?.length);
  }
});
