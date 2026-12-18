import type { AppearanceDTO } from "@shared/types";

export function winterWallpaperSettings(
  sunny: boolean,
  settings: Pick<AppearanceDTO, "wallpaperFit" | "wallpaperPanFocusX">,
  pane: { width: number; height: number }
) {
  const pan = settings.wallpaperFit === "pan";
  // Wide crops can show both the bench and tower. Narrow crops start near the clocks.
  const focus = pane.width >= pane.height * 1.15 ? .5 : .74;
  return {
    wallpaperFit: sunny || pan ? "pan" as const : "cover" as const,
    wallpaperPanFocusX: sunny && !pan ? focus : settings.wallpaperPanFocusX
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
