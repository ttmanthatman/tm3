// App.vue 用的薄封装：把导航控制器接进组件生命周期。
// 幂等安装，卸载时彻底清理（原生监听、手势监听、进行中的手势状态）。

import { onBeforeUnmount, onMounted } from "vue";
import { registerBackLayer } from "./backLayers.js";
import {
  createAndroidNavigationController,
  type AndroidNavigationController,
  type AndroidNavigationOptions
} from "./navigationController.js";
import "./navigation.css";

export interface UseAndroidNavigationReturn extends Omit<
  AndroidNavigationController,
  "install" | "cleanup"
> {
  dispose: () => void;
}

export function useAndroidNavigation(
  options: AndroidNavigationOptions
): UseAndroidNavigationReturn {
  const controller = createAndroidNavigationController(options);
  onMounted(() => controller.install());
  onBeforeUnmount(() => controller.cleanup());
  return {
    dragging: controller.dragging,
    progress: controller.progress,
    drawerStyle: controller.drawerStyle,
    scrimStyle: controller.scrimStyle,
    handleBack: controller.handleBack,
    isMobileLayout: controller.isMobileLayout,
    registerBackLayer,
    dispose: () => controller.cleanup()
  };
}
