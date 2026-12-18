import { api } from "../../api";
import { mapThemeImages, MAX_THEME_BYTES, themeManifest, themeImageName } from "@shared/themePack";
import type { ThemeDTO } from "@shared/types";
import { resolveResources } from "../themes/winterScenes";

export async function uploadThemeArchive(file: File) {
  if (file.size > MAX_THEME_BYTES) throw new Error("主题包不能超过 16 MB");
  const body = new FormData();
  body.append("file", file);
  return (await api<{ theme: ThemeDTO }>("/api/admin/theme-packs", { method: "POST", body })).theme;
}

export async function exportThemeArchive(theme: ThemeDTO, bundled: ThemeDTO[]) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const images = new Map<string, string>();
  const resources = mapThemeImages(resolveResources(theme, bundled), url => {
    if (!/^\/(themes|api\/theme-assets)\/[a-z0-9-]+\//.test(url)) throw new Error("主题图片地址无效");
    const name = url.split("/").pop()!;
    if (!themeImageName.test(name)) throw new Error("主题图片名称无效");
    if (!images.has(url)) images.set(url, `asset-${images.size + 1}.${name.split(".").pop()}`);
    return images.get(url)!;
  });
  const { id, name, font, palette, snowCaps, snowfall } = theme;
  const manifest = themeManifest.parse({ version: 1, id, name, font, palette, snowCaps, snowfall, resources });
  zip.file("theme.json", JSON.stringify(manifest, null, 2));
  for (const [url, file] of images) {
    const response = await fetch(url);
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("主题图片读取失败");
    zip.file(file, await response.blob());
  }
  const link = document.createElement("a");
  link.download = `${name}.zip`;
  link.href = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}
