// 安卓壳「系统分享」接收入口：
// 仅在 ChangLiao WebView 内监听 window 上的 changliao-share 自定义事件；
// 网页端（非壳）不注册任何监听，行为完全不变（不影响网页）。
// 解析、计划构建与发送的纯逻辑都在 shareIntake.ts，本组合式函数保持轻薄。

import { onBeforeUnmount, onMounted, ref } from "vue";
import { isChangLiaoShell } from "../../../nativeShell.js";
import {
  SHARE_EVENT_NAME,
  parseShareEvent,
  sendSharePlan,
  type SharePayload,
  type ShareSendDeps,
  type ShareSendOutcome,
  type ShareSendPlan
} from "./shareIntake.js";

export function useShareIntake() {
  const shareOpen = ref(false);
  const sharePayload = ref<SharePayload | null>(null);
  const shareBusy = ref(false);
  const shareError = ref("");
  const shareResult = ref<ShareSendOutcome | null>(null);
  let handler: ((event: Event) => void) | null = null;

  /** 面板已打开时又收到新分享：直接替换 payload、清空错误与结果，
   *  面板（watch payload）会回到第 1 步「内容预览」。 */
  function handleShareEvent(event: Event) {
    if (shareBusy.value) {
      shareError.value = "正在发送上一条分享，请稍后重新分享";
      return;
    }
    const payload = parseShareEvent((event as CustomEvent).detail);
    if (!payload) return;
    sharePayload.value = payload;
    shareError.value = "";
    shareResult.value = null;
    shareOpen.value = true;
  }

  /** 面板确认按钮 → 交给 sendSharePlan 执行；结果落在 shareResult，错误落在 shareError。 */
  async function submitShare(plan: ShareSendPlan, deps: ShareSendDeps): Promise<void> {
    if (shareBusy.value) return;
    shareBusy.value = true;
    shareError.value = "";
    try {
      shareResult.value = await sendSharePlan(plan, deps);
    } catch (error) {
      shareResult.value = null;
      shareError.value = error instanceof Error && error.message ? error.message : "分享发送失败";
    } finally {
      shareBusy.value = false;
    }
  }

  function closeShare() {
    shareOpen.value = false;
    shareError.value = "";
    sharePayload.value = null;
    shareResult.value = null;
  }

  /** 取走当前 payload（取走后置空），供需要一次性消费内容的调用方使用。 */
  function takeShare(): SharePayload | null {
    const current = sharePayload.value;
    sharePayload.value = null;
    return current;
  }

  onMounted(() => {
    if (!isChangLiaoShell()) return;
    handler = handleShareEvent;
    window.addEventListener(SHARE_EVENT_NAME, handler);
  });

  onBeforeUnmount(() => {
    if (handler) window.removeEventListener(SHARE_EVENT_NAME, handler);
    handler = null;
  });

  return {
    shareOpen,
    sharePayload,
    shareBusy,
    shareError,
    shareResult,
    submitShare,
    closeShare,
    takeShare
  };
}
