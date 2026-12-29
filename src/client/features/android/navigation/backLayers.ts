// 安卓返回键的浮层登记表与级联处理。
// App.vue 的 closeTopmostOverlay 是一份硬编码的关闭级联；新安卓壳的返回键走这里：
// 共享弹窗栈 → 已登记的业务浮层（后登记的先关，LIFO）→ 集成方的 closeOverlay → 未消费。
// 登记表本身不依赖 DOM，方便 node:test 直接覆盖；弹窗栈取用器可注入。

import { sharedModalStack } from "../../../components/ui/modalStack.js";

export interface BackLayer {
  /** 稳定 id；同一 id 重复登记会覆盖旧条目而不会产生重复。 */
  id: string;
  isOpen: () => boolean;
  close: () => void;
}

export type UnregisterBackLayer = () => void;

export interface BackLayerRegistry {
  register: (layer: BackLayer) => UnregisterBackLayer;
  /** 关闭最上层已打开的浮层；返回是否有关卡被消费。 */
  closeTopOpen: () => boolean;
  /** 仅测试使用。 */
  size: () => number;
  has: (id: string) => boolean;
  /** 仅测试使用：清空登记表。 */
  clear: () => void;
}

export function createBackLayerRegistry(): BackLayerRegistry {
  const layers: BackLayer[] = [];
  return {
    register(layer) {
      const existing = layers.findIndex((row) => row.id === layer.id);
      if (existing >= 0) layers.splice(existing, 1);
      layers.push(layer);
      return () => {
        const index = layers.indexOf(layer);
        if (index >= 0) layers.splice(index, 1);
      };
    },
    closeTopOpen() {
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        const layer = layers[index];
        if (!layer.isOpen()) continue;
        layer.close();
        return true;
      }
      return false;
    },
    size: () => layers.length,
    has: (id) => layers.some((layer) => layer.id === id),
    clear: () => layers.splice(0, layers.length)
  };
}

const shared = createBackLayerRegistry();

/** 全局共享登记表：频道抽屉、阅读设置等各自在挂载时登记自己。 */
export function registerBackLayer(layer: BackLayer): UnregisterBackLayer {
  return shared.register(layer);
}

/** 仅测试使用：清空共享登记表。 */
export function resetSharedBackLayersForTests(): void {
  shared.clear();
}

export interface AndroidBackHandlerOptions {
  /** 集成方现有的 Escape/返回级联（App.vue 的 closeTopmostOverlay）。 */
  closeOverlay: () => boolean;
  /** 可注入的弹窗栈取用器；默认 sharedModalStack().requestCloseTop()。测试注入桩以避开 DOM。 */
  requestModalClose?: () => boolean;
  /** 可注入的业务浮层登记表；默认共享登记表。 */
  layers?: BackLayerRegistry;
}

/**
 * 一次系统返回键的级联：弹窗栈 → 业务浮层（LIFO）→ closeOverlay → false。
 * 返回 true 表示网页消费了这次返回；false 表示已到根界面，原生侧退到后台。
 */
export function createAndroidBackHandler(options: AndroidBackHandlerOptions): () => boolean {
  const registry = options.layers ?? shared;
  const requestModalClose =
    options.requestModalClose ??
    (() => (typeof document === "undefined" ? false : sharedModalStack().requestCloseTop()));
  return () => {
    if (requestModalClose()) return true;
    if (registry.closeTopOpen()) return true;
    return options.closeOverlay();
  };
}
