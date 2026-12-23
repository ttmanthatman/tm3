import type { AppearanceDTO } from "@shared/types";

export function winterWallpaperSettings(
  narrowFocus: number | undefined,
  settings: Pick<AppearanceDTO, "wallpaperFit" | "wallpaperPanFocusX">,
  pane: { width: number; height: number },
  autoPan = true
) {
  const pan = settings.wallpaperFit === "pan";
  const panorama = narrowFocus !== undefined;
  // Wide crops show more of the scene. Narrow crops start near the clocks.
  const focus = panorama && pane.width >= pane.height * 1.15 ? .5 : narrowFocus;
  return {
    wallpaperFit: (autoPan && panorama) || pan ? "pan" as const : "cover" as const,
    wallpaperPanFocusX: pan ? settings.wallpaperPanFocusX : focus ?? settings.wallpaperPanFocusX
  };
}

export const WINTER_SCENE_WIDTH = 1536;
export const WINTER_SCENE_HEIGHT = 1024;

/** Same cover scale and percentage positioning as the static wallpaper. */
export function winterSceneFrame(width: number, height: number, positionX: number, imageWidth = WINTER_SCENE_WIDTH, imageHeight = WINTER_SCENE_HEIGHT) {
  const scale = Math.max(width / imageWidth, height / imageHeight);
  return {
    scale,
    left: (width - imageWidth * scale) * positionX,
    top: (height - imageHeight * scale) / 2
  };
}
