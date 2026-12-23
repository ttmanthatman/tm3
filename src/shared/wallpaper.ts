import type { AppearanceDTO } from "./types.js";

export const WALLPAPER_SOURCES = ["theme", "image", "parallax", "off"] as const;
export type WallpaperSource = typeof WALLPAPER_SOURCES[number];

export type WallpaperConfig = Pick<AppearanceDTO, "wallpaperPath" | "wallpaperFit" | "wallpaperPanFocusX" | "wallpaperPanDirection" | "wallpaperPanSpeed">;
export type WallpaperPreference = { mode: "follow" | "personal" | "off"; config?: WallpaperConfig };
export type WallpaperImage = { id: string; fileName: string; contributorId: number; contributorName: string; createdAt: string; withdrawn?: boolean; banned?: boolean };
export type WallpaperState = { images: WallpaperImage[]; shared: WallpaperConfig; version: string; updatedBy: string; preference: WallpaperPreference };
export const defaultWallpaper: WallpaperConfig = { wallpaperPath: null, wallpaperFit: "cover", wallpaperPanFocusX: 0.5, wallpaperPanDirection: "left", wallpaperPanSpeed: 0.18 };
type ChatBackground = { source: WallpaperSource; config: WallpaperConfig };

export function resolveChatBackground(
  appearance: WallpaperConfig & Pick<AppearanceDTO, "wallpaperSource" | "parallaxKit">,
  state: WallpaperState | null,
  hasThemeArt: boolean
): ChatBackground {
  const image = (config: WallpaperConfig): ChatBackground => ({
    source: "image",
    config: state?.images.some(item => item.fileName === config.wallpaperPath && item.banned) ? defaultWallpaper : config
  });

  if (state?.preference.mode === "off") return { source: "off", config: defaultWallpaper };
  if (state?.preference.mode === "personal") return image(state.preference.config || defaultWallpaper);

  const source = appearance.wallpaperSource;
  if (source === "image") return image(appearance);
  if (source) return { source, config: source === "theme" ? appearance : defaultWallpaper };

  // Preserve the effective background of existing installations until an administrator picks a source.
  if (hasThemeArt) return { source: "theme", config: appearance };
  if (state && state.version !== "legacy") return image(state.shared);
  if (appearance.parallaxKit && appearance.parallaxKit !== "none") return { source: "parallax", config: defaultWallpaper };
  const config = state?.shared || appearance;
  return config.wallpaperPath ? image(config) : { source: "theme", config: appearance };
}

export function wallpaperFitPresentation(fit: WallpaperConfig["wallpaperFit"]) {
  if (fit === "pan") return { size: "auto 100%", repeat: "no-repeat" };
  if (fit === "contain") return { size: "contain", repeat: "no-repeat" };
  if (fit === "stretch") return { size: "100% 100%", repeat: "no-repeat" };
  if (fit === "repeat") return { size: "auto", repeat: "repeat" };
  return { size: "cover", repeat: "no-repeat" };
}
