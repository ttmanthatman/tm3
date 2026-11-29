export const WINTER_SCENE_WIDTH = 1536;
export const WINTER_SCENE_HEIGHT = 1024;

/** Same cover scale and percentage positioning as the static wallpaper. */
export function winterSceneFrame(width: number, height: number, positionX: number) {
  const scale = Math.max(width / WINTER_SCENE_WIDTH, height / WINTER_SCENE_HEIGHT);
  return {
    scale,
    left: (width - WINTER_SCENE_WIDTH * scale) * positionX,
    top: (height - WINTER_SCENE_HEIGHT * scale) / 2
  };
}
