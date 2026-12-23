import { computed, ref, watch, type Ref } from "vue";
import { advanceWallpaperPan, initialWallpaperPanOffset, wallpaperPanBounds, wallpaperPanLayerPresentation, type WallpaperPanBounds, type WallpaperPanDirection } from "@shared/wallpaperPan";
import type { WallpaperConfig } from "@shared/wallpaper";

export function useWallpaperPreviewPan(
  pane: Ref<HTMLElement | null>,
  image: Ref<HTMLImageElement | null>,
  source: Ref<string>,
  config: Ref<WallpaperConfig>
) {
  const frame = ref({ ready: false, width: 0, offset: 0 });
  let bounds: WallpaperPanBounds | undefined;
  let direction: WallpaperPanDirection = "left";
  let lastScroll = 0;

  function measure() {
    const element = pane.value;
    const painting = image.value;
    if (config.value.wallpaperFit !== "pan" || !element?.clientWidth || !element.clientHeight || !painting?.naturalWidth) {
      bounds = undefined;
      frame.value = { ready: false, width: 0, offset: 0 };
      return;
    }
    bounds = wallpaperPanBounds(element.clientWidth, element.clientHeight, painting.naturalWidth, painting.naturalHeight);
    direction = config.value.wallpaperPanDirection;
    frame.value = { ready: true, width: bounds.imageWidth, offset: initialWallpaperPanOffset(bounds, config.value.wallpaperPanFocusX) };
  }

  function scroll(event: Event) {
    const top = (event.currentTarget as HTMLElement).scrollTop;
    const distance = Math.abs(top - lastScroll);
    lastScroll = top;
    if (!bounds || !distance || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = advanceWallpaperPan(frame.value.offset, direction, distance * config.value.wallpaperPanSpeed, bounds);
    direction = next.direction;
    frame.value.offset = next.offset;
  }

  watch(pane, (element, _, cleanup) => {
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    cleanup(() => observer.disconnect());
  }, { flush: "post" });

  watch([source, image, () => config.value.wallpaperFit, () => config.value.wallpaperPanFocusX, () => config.value.wallpaperPanDirection], measure, { flush: "post" });

  return {
    frame, measure, scroll,
    style: computed(() => frame.value.ready ? wallpaperPanLayerPresentation(frame.value.width, frame.value.offset) : undefined)
  };
}
