import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Uint8ArrayReader, ZipReader } from "@zip.js/zip.js";
import sharp from "sharp";
import { z } from "zod";
import { defaultPalette } from "../../shared/themes.js";
import { mapThemeImages, MAX_THEME_BYTES, themeImageName, themeManifest, themeResources, type ThemeManifest, type ThemeResources } from "../../shared/themePack.js";
import type { ThemeDTO } from "../../shared/types.js";
import { DIST_CLIENT, ROOT, STORAGE_ROOT } from "../storageDirs.js";

const bundledDir = path.join(fs.existsSync(path.join(ROOT, "public/themes")) ? path.join(ROOT, "public") : DIST_CLIENT, "themes");
export const themeDirectory = path.join(STORAGE_ROOT, "theme-packs");
export const packHash = /^[a-f0-9]{64}$/;

function themeDto(manifest: ThemeManifest, pack: string, id: string, bundled = false): ThemeDTO {
  const { name, palette, font, snowCaps, snowfall, resources } = manifest;
  const wallpaper = bundled && pack === "christmas" ? "winter"
    : bundled && (pack === "sunny-winter" || pack === "old-town-winter") ? pack
    : resources.landscape ? "package" : "shared";
  return {
    id, name, pack, font, snowCaps, snowfall, wallpaper,
    palette: { ...defaultPalette, ...palette },
    resources: publicResources(resources, pack, bundled)
  };
}

function publicResources(resources: ThemeResources, pack: string, bundled = false) {
  return mapThemeImages(resources, name => `${bundled ? "/themes" : "/api/theme-assets"}/${pack}/${name}`);
}

const catalog = z.array(z.string().regex(/^[a-z0-9-]{1,32}$/)).min(1)
  .parse(JSON.parse(fs.readFileSync(path.join(bundledDir, "index.json"), "utf8")));
export const bundledThemes = catalog.map(pack => {
  const manifest = themeManifest.parse(JSON.parse(fs.readFileSync(path.join(bundledDir, pack, "theme.json"), "utf8")));
  return themeDto(manifest, pack, manifest.id || pack, true);
});

export async function readThemeResources(pack: string, directory = themeDirectory) {
  if (!packHash.test(pack)) return bundledThemes.find(theme => theme.pack === pack)?.resources;
  try {
    const data = await fs.promises.readFile(path.join(directory, pack, "resources.json"), "utf8");
    return publicResources(themeResources.parse(JSON.parse(data)), pack);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export class InvalidTheme extends Error {}

async function unpack(bytes: Buffer) {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
  const files = new Map<string, Buffer>();
  const seen = new Set<string>();
  let total = 0;
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      const name = entry.filename;
      if (entry.directory || entry.encrypted || files.size >= 32 || seen.has(name.toLowerCase()) ||
          (name !== "theme.json" && !themeImageName.test(name))) throw new InvalidTheme("主题包仅允许根目录的 theme.json 和图片，最多 32 个文件");
      seen.add(name.toLowerCase());
      const limit = name === "theme.json" ? 48 * 1024 : 8 * 1024 * 1024;
      if (entry.uncompressedSize > limit || total + entry.uncompressedSize > MAX_THEME_BYTES) throw new InvalidTheme("主题文件过大");
      const chunks: Buffer[] = [];
      let size = 0;
      await entry.getData(new WritableStream<Uint8Array>({
        write(chunk) {
          size += chunk.length;
          total += chunk.length;
          if (size > limit || total > MAX_THEME_BYTES) throw new InvalidTheme("主题解压超出限制");
          chunks.push(Buffer.from(chunk));
        }
      }), { checkSignature: true });
      files.set(name, Buffer.concat(chunks));
    }
  } finally {
    await reader.close();
  }
  return files;
}

async function validateArchive(bytes: Buffer) {
  const files = await unpack(bytes);
  const json = files.get("theme.json");
  if (!json) throw new InvalidTheme("主题包缺少 theme.json");
  files.delete("theme.json");
  const parsed = themeManifest.safeParse(JSON.parse(json.toString("utf8")));
  if (!parsed.success) throw new InvalidTheme(`主题配置无效，检查 ${parsed.error.issues[0].path.join(".") || "theme.json"}`);
  const manifest = parsed.data;
  const names = new Set<string>();
  mapThemeImages(manifest.resources, name => { names.add(name); return name; });
  if (names.size !== files.size) throw new InvalidTheme("图片与主题配置不匹配");
  let pixels = 0;
  let size = 0;
  for (const name of names) {
    const input = files.get(name);
    if (!input) throw new InvalidTheme(`缺少图片 ${name}`);
    const image = sharp(input, { limitInputPixels: 16_000_000, failOn: "warning" });
    const meta = await image.metadata();
    const format = name.split(".").pop()?.replace(/^jpg$/, "jpeg");
    pixels += meta.width * meta.height;
    if (meta.format !== format || (meta.pages ?? 1) > 1 || meta.orientation && meta.orientation !== 1 || pixels > 36_000_000)
      throw new InvalidTheme(`图片格式、方向或尺寸不支持，检查 ${name}`);
    for (const scene of [manifest.resources.landscape, manifest.resources.portrait]) {
      if (scene?.image === name && (scene.width !== meta.width || scene.height !== meta.height))
        throw new InvalidTheme(`墙纸尺寸与配置不符，检查 ${name}`);
    }
    // Re-encode decoded pixels, dropping metadata and any non-image content.
    const clean = await (format === "webp" ? image.webp({ lossless: true, effort: 2 })
      : format === "jpeg" ? image.jpeg({ quality: 95 }) : image.png()).toBuffer();
    size += clean.length;
    if (clean.length > 8 * 1024 * 1024 || size > MAX_THEME_BYTES - 65536) throw new InvalidTheme("处理后的图片过大");
    files.set(name, clean);
  }
  return { manifest, files };
}

export async function installTheme(bytes: Buffer, directory = themeDirectory) {
  const { manifest, files } = await validateArchive(bytes).catch(error => {
    if (error instanceof InvalidTheme) throw error;
    throw new InvalidTheme("无法读取主题包，请检查 ZIP、JSON 和图片格式");
  });
  const pack = createHash("sha256").update(bytes).digest("hex");
  const target = path.join(directory, pack);
  await fs.promises.mkdir(directory, { recursive: true });
  const temp = await fs.promises.mkdtemp(path.join(directory, ".upload-"));
  try {
    for (const [name, data] of files) await fs.promises.writeFile(path.join(temp, name), data);
    await fs.promises.writeFile(path.join(temp, "resources.json"), JSON.stringify(manifest.resources));
    try {
      await fs.promises.rename(temp, target);
    } catch (error) {
      if (!["EEXIST", "ENOTEMPTY"].includes((error as NodeJS.ErrnoException).code || "")) throw error;
    }
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true });
  }
  const id = manifest.id && !manifest.id.startsWith("@") && !bundledThemes.some(theme => theme.id === manifest.id)
    ? manifest.id : `theme-${pack.slice(0, 12)}`;
  return themeDto(manifest, pack, id);
}
