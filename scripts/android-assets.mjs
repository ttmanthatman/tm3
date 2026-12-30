import { createHash } from "node:crypto";
import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

// A failed export must fail the client build, never publish a partial snapshot.
const root = resolve("dist/client");
const { version } = JSON.parse(await readFile("package.json", "utf8"));
if (!/^\d+\.\d+\.\d+[\w.+-]*$/.test(version)) throw new Error("Invalid client version");
const hash = data => createHash("sha256").update(data).digest("hex");
const files = {}, publicFiles = {};
let total = 0;
async function add(path, group) {
  if (path.length > 512 || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(path) || path.includes("..") || path.split("/").some(part => part.startsWith("."))) {
    throw new Error("Unsupported Android asset path " + path);
  }
  const bytes = await readFile(resolve(root, path));
  if (!bytes.length || bytes.length > 16 * 1024 * 1024) throw new Error("Invalid Android asset size " + path);
  total += bytes.length;
  group[path] = { sha256: hash(bytes), size: bytes.length };
}
for (const name of ["index.html", "chat-startup.js"]) await add(name, files);
for (const name of (await readdir(resolve(root, "assets"))).sort()) {
  if (!name.endsWith(".map")) await add("assets/" + name, files);
}
// Older APKs only understand the flat Vite files list. Keep public assets separate.
await add("manifest.json", publicFiles);
for (const dir of ["images", "themes", "bottles"]) {
  const entries = await readdir(resolve(root, dir), { recursive: true, withFileTypes: true });
  for (const item of entries) {
    if (!item.isFile() || !/\.(?:png|webp|svg|jpe?g|gif|avif|json|woff2?|ttf|ico)$/i.test(item.name)) continue;
    const relative = resolve(item.parentPath, item.name).slice(root.length + 1).replaceAll("\\", "/");
    await add(relative, publicFiles);
  }
}
const entries = { ...files, ...publicFiles };
const paths = Object.keys(entries).sort();
if (paths.length > 1500 || total > 128 * 1024 * 1024) throw new Error("Android client snapshot exceeds protocol limits");
const html = await readFile(resolve(root, "index.html"), "utf8");
// The WebView resolves the versioned startup script by its bundle path.
const bootstrap = [...html.matchAll(/(?:src|href)="\/(?:(assets\/[^"]+)|(chat-startup\.js)(?:\?v=\d+)?)"/g)]
  .map(([, asset, startupScript]) => asset ?? startupScript);
if (!bootstrap.includes("chat-startup.js") || !bootstrap.some(name => name.startsWith("assets/") && name.endsWith(".js")) ||
    bootstrap.some(name => !Object.hasOwn(files, name))) throw new Error("Missing Android entry resources");
const build = hash(version + "\n" + paths.map(name => name + ":" + entries[name].size + ":" + entries[name].sha256 + "\n").join(""));
const output = JSON.stringify({ format: 2, version, build, settingsMenu: true, files, publicFiles });
if (Buffer.byteLength(output) > 512 * 1024) throw new Error("Android manifest exceeds protocol limit");
const dest = resolve(root, "android-assets.json");
await writeFile(dest + ".tmp", output);
await rename(dest + ".tmp", dest);
console.log("Android web assets", version, build.slice(0, 12), paths.length, "files");
