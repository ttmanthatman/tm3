import { computed, onBeforeUnmount, ref, watch, type Ref } from "vue";
import { winterScene, type WinterTowerSymbol } from "./winterScenes";
import { winterSceneFrame } from "./winterScene";

/** Wallpaper and overlays share the same measured pane and native artwork size. */
export function useWinterScene(pane: Ref<HTMLElement | null>, enabled: Ref<boolean>, symbol: Ref<WinterTowerSymbol>, pan?: Ref<{ enabled: boolean; ready: boolean; width: number; offset: number }>) {
  const size = ref({ width: 1536, height: 1024 });
  let observer: ResizeObserver | undefined;
  const stop = watch([pane, enabled], ([element, active]) => {
    observer?.disconnect();
    observer = undefined;
    if (!element || !active) return;
    const measure = () => {
      if (element.clientWidth && element.clientHeight) size.value = { width: element.clientWidth, height: element.clientHeight };
    };
    observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
  }, { immediate: true, flush: "post" });
  onBeforeUnmount(() => { stop(); observer?.disconnect(); });
  const scene = computed(() => winterScene(size.value.width < size.value.height ? "portrait" : "landscape", symbol.value));
  const frameStyle = computed(() => {
    const image = scene.value;
    const frame = winterSceneFrame(size.value.width, size.value.height, .5, image.width, image.height);
    if (pan?.value.enabled && pan.value.ready && pan.value.width > 0) {
      frame.scale = pan.value.width / image.width;
      frame.left = pan.value.offset;
      frame.top = (size.value.height - image.height * frame.scale) / 2;
    }
    return { left: `${frame.left}px`, top: `${frame.top}px`, width: `${image.width}px`, height: `${image.height}px`, transform: `scale(${frame.scale})` };
  });
  return { scene, frameStyle };
}
