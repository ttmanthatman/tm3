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
