// 安卓壳导航控制器：返回键级联 + 抽屉边缘手势 + 跟手进度状态。
// 刻意不使用 onMounted/onBeforeUnmount（useAndroidNavigation.ts 负责接生命周期），
// 让 node:test 可以像普通对象一样直接 install/cleanup。

import { computed, ref, type ComputedRef, type CSSProperties, type Ref } from "vue";
import {
  isChangLiaoShell,
  setupNativeShell,
  type NativeShellCleanup
} from "../../../nativeShell.js";
import {
  createAndroidBackHandler,
  registerBackLayer,
  type BackLayerRegistry,
  type UnregisterBackLayer
} from "./backLayers.js";
import { createEdgeSwipeDrawer, type EdgeSwipeDrawer } from "./edgeSwipeDrawer.js";

/** 与 responsive.css 中固定定位 .channel-pane 的媒体查询保持一致。 */
export const MOBILE_DRAWER_QUERY = "(max-width: 760px)";

export interface AndroidNavigationOptions {
  /** 频道抽屉开合状态（App.vue 的 showChannels）。 */
  isOpen: () => boolean;
  setOpen: (open: boolean) => void;
  /** 集成方现有的 Escape/返回级联（App.vue 的 closeTopmostOverlay）。 */
  closeOverlay: () => boolean;
  /** 认领手势时掐断圣经右滑（App.vue 的 cancelBibleSwipe）。 */
  cancelBibleSwipe: () => void;
  /** 集成方的额外开关（如 !chatWorkspaceHidden）；与基础条件取与。 */
  enabled?: () => boolean;
  /** 抽屉面板元素，用于实际宽度与推回关闭命中。 */
  paneEl?: () => HTMLElement | null;
  scrimEl?: () => HTMLElement | null;
  /** 移动布局媒体查询，默认 "(max-width: 760px)"。 */
  mobileQuery?: string;
  /** 注入 window/document 以便测试。 */
  win?: Window;
  doc?: Document;
  /** 注入弹窗栈取用器，测试免 DOM。 */
  requestModalClose?: () => boolean;
  /** 注入浮层登记表，测试免共享状态。 */
  layers?: BackLayerRegistry;
}

export interface AndroidNavigationController {
  install: () => void;
  cleanup: () => void;
  /** 手势进行中（认领后到抬指判定完成）。 */
  dragging: Ref<boolean>;
  /** 跟手进度；null = 无内联样式，交给 CSS 类过渡。 */
  progress: Ref<number | null>;
  drawerStyle: ComputedRef<CSSProperties | undefined>;
  scrimStyle: ComputedRef<CSSProperties | undefined>;
  handleBack: () => boolean;
  isMobileLayout: () => boolean;
  registerBackLayer: (layer: {
    id: string;
    isOpen: () => boolean;
    close: () => void;
  }) => UnregisterBackLayer;
}

const FALLBACK_MAX_WIDTH = 310;
const FALLBACK_VIEWPORT_RATIO = 0.86;

export function createAndroidNavigationController(
  options: AndroidNavigationOptions
): AndroidNavigationController {
  const win = options.win ?? (typeof window !== "undefined" ? window : undefined);
  const doc = options.doc ?? (typeof document !== "undefined" ? document : undefined);
  const mobileQuery = options.mobileQuery ?? MOBILE_DRAWER_QUERY;

  const dragging = ref(false);
  const progress = ref<number | null>(null);
  let releaseToken = 0;

  function isMobileLayout(): boolean {
    const matcher = win?.matchMedia?.(mobileQuery);
    return matcher ? matcher.matches : false;
  }

  function modalPresent(): boolean {
    try {
      return !!doc?.querySelector?.(".modal-shell");
    } catch {
      return false;
    }
  }

  const handleBack = createAndroidBackHandler({
    closeOverlay: options.closeOverlay,
    requestModalClose: options.requestModalClose,
    layers: options.layers
  });

  function paneWidth(): number {
    const pane = options.paneEl?.();
    const width = pane?.getBoundingClientRect?.().width;
    if (typeof width === "number" && Number.isFinite(width) && width > 0) return width;
    const viewport = win?.innerWidth || doc?.documentElement?.clientWidth || FALLBACK_MAX_WIDTH;
    return Math.min(FALLBACK_MAX_WIDTH, viewport * FALLBACK_VIEWPORT_RATIO);
  }

  const drawerStyle = computed<CSSProperties | undefined>(() => {
    if (progress.value === null) return undefined;
    return {
      transform: `translateX(${((progress.value - 1) * 100).toFixed(4)}%)`,
      transition: "none"
    };
  });

  const scrimStyle = computed<CSSProperties | undefined>(() => {
    if (progress.value === null) return undefined;
    return { opacity: progress.value.toFixed(4), transition: "none" };
  });

  function scheduleProgressRelease(): void {
    const token = ++releaseToken;
    const release = () => {
      if (releaseToken !== token) return;
      progress.value = null;
    };
    const schedule = win?.requestAnimationFrame?.bind(win);
    if (schedule) schedule(() => schedule(release));
    else setTimeout(release, 32);
  }

  let drawer: EdgeSwipeDrawer | null = null;
  let shellCleanup: NativeShellCleanup | null = null;
  let unregisterDrawerLayer: UnregisterBackLayer | null = null;
  let installed = false;

  // 与 handleBack 消费同一个登记表（注入优先，否则共享表）。
  const registerDrawerLayer = options.layers ? options.layers.register : registerBackLayer;

  return {
    dragging,
    progress,
    drawerStyle,
    scrimStyle,
    handleBack,
    isMobileLayout,
    registerBackLayer,
    install() {
      if (installed) return;
      installed = true;
      // closeTopmostOverlay 不关频道抽屉，所以抽屉自己登记成返回关卡；
      // 排在最先登记 = 级联里最靠下的兜底，阅读设置等后登记的子面板先关。
      unregisterDrawerLayer = registerDrawerLayer({
        id: "android-channel-drawer",
        isOpen: options.isOpen,
        close: () => options.setOpen(false)
      });
      shellCleanup = setupNativeShell({ onBackButton: handleBack }, win);
      drawer = createEdgeSwipeDrawer({
        // 「拉开」条件：集成方开关 + 抽屉未开 + 移动布局 + 无弹窗。
        enabled: () =>
          (options.enabled?.() ?? true) && !options.isOpen() && isMobileLayout() && !modalPresent(),
        // 「推回」条件：抽屉已开 + 移动布局 + 无弹窗（集成方开关不拦推回）。
        closeEnabled: () => isMobileLayout() && !modalPresent(),
        isOpen: options.isOpen,
        paneEl: () => options.paneEl?.() ?? null,
        onMove: (value) => {
          progress.value = value;
          dragging.value = true;
        },
        onSettle: (open) => {
          dragging.value = false;
          // 同一个 tick 里先落状态（类名切换、内联样式仍钉住当前位置），
          // 下一帧再撤内联样式，让 .channel-pane 自身的 transition 完成吸附，避免闪烁。
          options.setOpen(open);
          scheduleProgressRelease();
        },
        onAbort: () => {
          dragging.value = false;
          scheduleProgressRelease();
        },
        cancelBibleSwipe: options.cancelBibleSwipe,
        isShell: () => (win ? isChangLiaoShell(win) : false),
        doc,
        win
      });
      drawer.attach();
    },
    cleanup() {
      if (!installed) return;
      installed = false;
      releaseToken += 1;
      drawer?.detach();
      drawer = null;
      shellCleanup?.();
      shellCleanup = null;
      unregisterDrawerLayer?.();
      unregisterDrawerLayer = null;
      dragging.value = false;
      progress.value = null;
    }
  };
}
