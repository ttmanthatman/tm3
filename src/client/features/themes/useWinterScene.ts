import { computed, onBeforeUnmount, ref, watch, type Ref } from "vue";
import type { AppearanceDTO, ThemeDTO } from "@shared/types";
import { initialWallpaperPanOffset, wallpaperPanBounds } from "@shared/wallpaperPan";
import { winterPanoramas, winterScene, type WinterTowerSymbol } from "./winterScenes";
import { winterSceneFrame, winterWallpaperSettings } from "./winterScene";

/** Wallpaper and overlays share the same measured pane and native artwork size. */
export function useWinterScene(
  pane: Ref<HTMLElement | null>,
  wallpaper: Ref<ThemeDTO["wallpaper"]>,
  symbol: Ref<WinterTowerSymbol>,
  appearance: Ref<Pick<AppearanceDTO, "wallpaperFit" | "wallpaperPanFocusX">>,
  pan?: Ref<{ ready: boolean; width: number; offset: number }>
) {
  const panorama = computed(() => {
    const artwork = wallpaper.value;
    return artwork && artwork !== "shared" && artwork !== "winter" ? winterPanoramas[artwork] : undefined;
  });
  const active = computed(() => wallpaper.value === "winter" || !!panorama.value);
  const size = ref({ width: 1536, height: 1024 });
  let observer: ResizeObserver | undefined;
  const stop = watch([pane, active], ([element, enabled]) => {
    observer?.disconnect();
    observer = undefined;
    if (!element || !enabled) return;
    const measure = () => {
      if (element.clientWidth && element.clientHeight) size.value = { width: element.clientWidth, height: element.clientHeight };
    };
    observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
  }, { immediate: true, flush: "post" });
  onBeforeUnmount(() => { stop(); observer?.disconnect(); });
  const scene = computed(() => panorama.value ??
    winterScene(size.value.width < size.value.height ? "portrait" : "landscape", symbol.value));
  const settings = computed(() => winterWallpaperSettings(panorama.value?.narrowFocus, appearance.value, size.value));
  const frameStyle = computed(() => {
    const image = scene.value;
    const frame = winterSceneFrame(size.value.width, size.value.height, .5, image.width, image.height);
    if (settings.value.wallpaperFit === "pan" && pan?.value.ready && pan.value.width > 0) {
      frame.scale = pan.value.width / image.width;
      frame.left = pan.value.offset;
      frame.top = (size.value.height - image.height * frame.scale) / 2;
    } else if (settings.value.wallpaperFit === "pan") {
      const bounds = wallpaperPanBounds(size.value.width, size.value.height, image.width, image.height);
      frame.left = initialWallpaperPanOffset(bounds, settings.value.wallpaperPanFocusX);
    }
    return { left: `${frame.left}px`, top: `${frame.top}px`, width: `${image.width}px`, height: `${image.height}px`, transform: `scale(${frame.scale})` };
  });
  return { active, scene, settings, frameStyle };
}
