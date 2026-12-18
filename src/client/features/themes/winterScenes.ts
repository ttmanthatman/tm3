import type { ThemeArtwork, ThemeResources } from "@shared/themePack";
import type { ThemeDTO } from "@shared/types";

export type WinterOrientation = "landscape" | "portrait";
export type WinterTowerSymbol = "cross" | "star";
export type WinterClockFace = NonNullable<ThemeArtwork["clocks"]>[number];

// Older custom skins choose a shared painting or snow effects by name.
// Resolve them before preview, rendering or exporting a portable archive.
export function resolveResources(theme: ThemeDTO, bundled: ThemeDTO[]): ThemeResources {
  const resources = theme.resources ?? {};
  const snow = bundled.find(item => item.wallpaper === "winter")?.resources;
  const scene = theme.wallpaper === "package" ? resources
    : theme.wallpaper && theme.wallpaper !== "shared"
      ? bundled.find(item => item.wallpaper === theme.wallpaper)?.resources : undefined;
  return {
    ...resources, landscape: scene?.landscape, portrait: scene?.portrait,
    cover: scene?.cover ?? resources.cover, coverY: scene?.coverY ?? resources.coverY,
    caps: resources.caps ?? (theme.snowCaps ? snow?.caps : undefined),
    particles: resources.particles ?? (theme.snowfall ? snow?.particles : undefined)
  };
}

export function wallpaperScene(resources: ThemeResources, orientation: WinterOrientation, symbol: WinterTowerSymbol) {
  const portrait = orientation === "portrait" && resources.portrait;
  const artwork = portrait || resources.landscape;
  return {
    ...artwork, orientation: portrait ? "portrait" : "landscape",
    url: artwork?.image ?? "", width: artwork?.width ?? 1, height: artwork?.height ?? 1,
    symbol: artwork?.towerTip ? symbol : null, towerTip: artwork?.towerTip ?? null,
    lights: artwork?.lights ?? [], clocks: artwork?.clocks ?? []
  };
}
export type WinterScene = ReturnType<typeof wallpaperScene>;
