// 频道抽屉的左边缘右滑跟手手势引擎（仅新安卓壳启用）。
//
// 关键约束：
// - 只认起点在左边缘 20px 内的右滑；圣经右滑导航自己忽略 clientX <= 20 的触摸，
//   因此两个手势永远不可能对同一次触摸同时生效。
// - touchmove 以 passive:false 挂载，只有手势被认领后才 preventDefault，
//   边缘区之外的纵向滚动行为完全不受影响。
// - 认领瞬间调用 cancelBibleSwipe，使同一次触摸的圣经右滑必然失效。
// - 跟手进度 progress = clamp(dx / 抽屉宽度)，宽度取面板实际宽度，退回 min(310px, 86vw)，
//   与 responsive.css 的 .channel-pane 规则保持一致。

import { isChangLiaoShell } from "../../../nativeShell.js";

export type EdgeSwipeMode = "open" | "close";

export interface EdgeSwipeDrawerOptions {
  /** 动态开关，只作用于「边缘拉开」：弹窗打开、非移动布局等返回 false。 */
  enabled: () => boolean;
  /** 动态开关，只作用于「按住面板推回关闭」；默认恒真。 */
  closeEnabled?: () => boolean;
  /** 抽屉当前是否打开；决定本次触摸是「拉开」还是「推回」。 */
  isOpen: () => boolean;
  /** 抽屉面板元素；用于实际宽度与「打开时按住面板左滑关闭」的命中判断。 */
  paneEl: () => HTMLElement | null;
  /** 认领后跟随手指移动，progress ∈ [0, 1]。 */
  onMove: (progress: number) => void;
  /** 手指抬起后按阈值/甩动速度判定最终状态。 */
  onSettle: (open: boolean) => void;
  /** 手势被中止（多点触摸、touchcancel）时回调，不产生开合决定。 */
  onAbort?: () => void;
  /** 认领瞬间调用一次，使同一次触摸的圣经右滑失效。 */
  cancelBibleSwipe: () => void;
  /** 默认 isChangLiaoShell()；测试注入。 */
  isShell?: () => boolean;
  doc?: Document;
  win?: Window;
  /** 左边缘判定区宽度，默认 20px（不得超过圣经右滑的 20px 忽略区）。 */
  edgeSize?: number;
  /** 认领所需的水平位移，默认 10px。 */
  slop?: number;
  /** 抬指时的开合进度阈值，默认 0.5。 */
  openThreshold?: number;
  /** 甩动判定速度，默认 0.5px/ms。 */
  velocityThreshold?: number;
  /** 甩动速度的取样窗口，默认 50ms。 */
  velocityWindowMs?: number;
}

export interface EdgeSwipeDrawer {
  attach: () => void;
  detach: () => void;
}

interface Sample {
  x: number;
  t: number;
}

interface TrackingState {
  mode: EdgeSwipeMode;
  startX: number;
  startY: number;
  /** 最近的触摸采样（认领点 + 各 touchmove），抬指时取末尾窗口算甩动速度。 */
  samples: Sample[];
}

interface CandidateState {
  mode: EdgeSwipeMode;
  startX: number;
  startY: number;
}

const DEFAULT_EDGE_SIZE = 20;
const DEFAULT_SLOP = 10;
const DEFAULT_OPEN_THRESHOLD = 0.5;
const DEFAULT_VELOCITY_THRESHOLD = 0.5;
const DEFAULT_VELOCITY_WINDOW_MS = 50;
const SAMPLE_LIMIT = 8;
const FALLBACK_MAX_WIDTH = 310;
const FALLBACK_VIEWPORT_RATIO = 0.86;

export function createEdgeSwipeDrawer(options: EdgeSwipeDrawerOptions): EdgeSwipeDrawer {
  const doc = options.doc ?? (typeof document !== "undefined" ? document : undefined);
  const win = options.win ?? (typeof window !== "undefined" ? window : undefined);
  const isShell = options.isShell ?? (() => (win ? isChangLiaoShell(win) : false));
  const edgeSize = options.edgeSize ?? DEFAULT_EDGE_SIZE;
  const slop = options.slop ?? DEFAULT_SLOP;
  const openThreshold = options.openThreshold ?? DEFAULT_OPEN_THRESHOLD;
  const velocityThreshold = options.velocityThreshold ?? DEFAULT_VELOCITY_THRESHOLD;
  const velocityWindowMs = options.velocityWindowMs ?? DEFAULT_VELOCITY_WINDOW_MS;

  let candidate: CandidateState | null = null;
  let tracking: TrackingState | null = null;
  let attached = false;

  function recordSample(state: TrackingState, x: number, t: number): void {
    const last = state.samples[state.samples.length - 1];
    if (last && last.x === x && last.t === t) return;
    state.samples.push({ x, t });
    if (state.samples.length > SAMPLE_LIMIT) state.samples.shift();
  }

  /**
   * 末尾窗口内的平均速度（px/ms），反映抬指前最后一段真实位移。
   * 真机上 touchend 的 changedTouches 坐标与最后一次 touchmove 相同，
   * 所以速度必须由最近的 move 采样得出，不能拿抬指点与上一次 move 相减。
   */
  function velocityOf(state: TrackingState): number {
    const samples = state.samples;
    const last = samples[samples.length - 1];
    if (!last) return 0;
    let early = samples[0];
    for (const sample of samples) {
      if (sample.t >= last.t - velocityWindowMs) {
        early = sample;
        break;
      }
    }
    if (early === last) return 0;
    return (last.x - early.x) / Math.max(1, last.t - early.t);
  }

  function drawerWidth(): number {
    const pane = options.paneEl();
    const rectWidth = pane?.getBoundingClientRect?.().width;
    if (typeof rectWidth === "number" && Number.isFinite(rectWidth) && rectWidth > 0)
      return rectWidth;
    const viewport = win?.innerWidth || doc?.documentElement?.clientWidth || FALLBACK_MAX_WIDTH;
    return Math.min(FALLBACK_MAX_WIDTH, viewport * FALLBACK_VIEWPORT_RATIO);
  }

  function progressFor(state: TrackingState, x: number): number {
    const raw =
      state.mode === "open"
        ? (x - state.startX) / drawerWidth()
        : 1 + (x - state.startX) / drawerWidth();
    return Math.min(1, Math.max(0, raw));
  }

  function touchOf(event: TouchEvent): { x: number; y: number; target: EventTarget | null } | null {
    const touch = event.touches?.[0];
    if (!touch) return null;
    return { x: touch.clientX, y: touch.clientY, target: event.target ?? null };
  }

  function inPane(target: EventTarget | null): boolean {
    const pane = options.paneEl();
    if (!pane || !target) return false;
    try {
      return pane.contains(target as Node);
    } catch {
      return false;
    }
  }

  function clearCandidate(): void {
    candidate = null;
  }

  function abortTracking(): void {
    if (!tracking) return;
    tracking = null;
    options.onAbort?.();
  }

  function handleTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 1) {
      // 任何第二根手指都会终结进行中的手势，避免坐标跳变。
      abortTracking();
      clearCandidate();
      return;
    }
    if (tracking) return;
    const touch = touchOf(event);
    if (!touch) return;
    if (options.isOpen()) {
      // 抽屉已开：按住面板本身左滑 = 推回关闭（与拉开共用同一套跟手逻辑）。
      if ((options.closeEnabled?.() ?? true) && inPane(touch.target)) {
        candidate = { mode: "close", startX: touch.x, startY: touch.y };
      }
      return;
    }
    // 抽屉关闭：只认左边缘起点的右滑。
    if (!options.enabled()) return;
    if (touch.x <= edgeSize) candidate = { mode: "open", startX: touch.x, startY: touch.y };
  }

  function handleTouchMove(event: TouchEvent): void {
    if (tracking) {
      const touch = touchOf(event);
      if (!touch) return;
      event.preventDefault();
      recordSample(
        tracking,
        touch.x,
        event.timeStamp || tracking.samples[tracking.samples.length - 1]?.t || 0
      );
      options.onMove(progressFor(tracking, touch.x));
      return;
    }
    if (!candidate || event.touches.length !== 1) {
      if (candidate) clearCandidate();
      return;
    }
    const touch = touchOf(event);
    if (!touch) return;
    const dx = touch.x - candidate.startX;
    const dy = touch.y - candidate.startY;
    const horizontal = Math.abs(dx) > slop && Math.abs(dx) > Math.abs(dy) * 1.2;
    if (horizontal) {
      const startTime = event.timeStamp || Date.now();
      tracking = {
        mode: candidate.mode,
        startX: candidate.startX,
        startY: candidate.startY,
        samples: [{ x: touch.x, t: startTime }]
      };
      clearCandidate();
      // 认领瞬间掐断同一次触摸的圣经右滑，并拦下后续的浏览器滚动。
      options.cancelBibleSwipe();
      event.preventDefault();
      options.onMove(progressFor(tracking, touch.x));
      return;
    }
    if (Math.abs(dy) > slop && Math.abs(dy) >= Math.abs(dx)) {
      // 纵向意图明确：放弃候选，滚动恢复正常（本监听也不再多做任何事）。
      clearCandidate();
    }
  }

  function settle(open: boolean): void {
    tracking = null;
    options.onSettle(open);
  }

  function handleTouchEnd(event: TouchEvent): void {
    if (candidate) {
      clearCandidate();
      return;
    }
    if (!tracking) return;
    const touch = event.changedTouches?.[0];
    const lastSample = tracking.samples[tracking.samples.length - 1];
    const x = touch ? touch.clientX : lastSample.x;
    const progress = progressFor(tracking, x);
    // 没有时间戳的抬指事件只贡献位置，不参与速度采样。
    if (event.timeStamp) recordSample(tracking, x, event.timeStamp);
    const velocity = velocityOf(tracking);
    if (velocity > velocityThreshold) settle(true);
    else if (velocity < -velocityThreshold) settle(false);
    else settle(progress >= openThreshold);
  }

  function handleTouchCancel(): void {
    clearCandidate();
    abortTracking();
  }

  return {
    attach() {
      // 非安卓壳（普通网页）整体不作为：一个监听器都不挂。
      if (attached || !doc || !win || !isShell()) return;
      attached = true;
      doc.addEventListener("touchstart", handleTouchStart, { passive: true });
      doc.addEventListener("touchmove", handleTouchMove, { passive: false });
      doc.addEventListener("touchend", handleTouchEnd, { passive: true });
      doc.addEventListener("touchcancel", handleTouchCancel, { passive: true });
    },
    detach() {
      if (!attached || !doc) return;
      attached = false;
      doc.removeEventListener("touchstart", handleTouchStart);
      doc.removeEventListener("touchmove", handleTouchMove);
      doc.removeEventListener("touchend", handleTouchEnd);
      doc.removeEventListener("touchcancel", handleTouchCancel);
      clearCandidate();
      tracking = null;
    }
  };
}
