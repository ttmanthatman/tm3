<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { featureLoadState } from "./asyncComponent";

const visible = ref(false);
const slow = ref(false);
let delay: number | undefined;
let deadline: number | undefined;
function clearTimers() {
  window.clearTimeout(delay);
  window.clearTimeout(deadline);
}
watch(() => featureLoadState.pending > 0, pending => {
  clearTimers();
  visible.value = false;
  slow.value = false;
  if (pending) {
    delay = window.setTimeout(() => { visible.value = true; }, 250);
    deadline = window.setTimeout(() => { slow.value = true; }, 15_000);
  }
}, { immediate: true });
onBeforeUnmount(clearTimers);
function reload() { window.location.reload(); }
</script>

<template>
  <section v-if="featureLoadState.failed || visible" class="async-feature-status" :role="featureLoadState.failed ? 'alert' : 'status'" aria-live="polite">
    <strong>{{ featureLoadState.failed ? "这项功能没有加载完成" : slow ? "网络较慢，仍在加载…" : "正在加载…" }}</strong>
    <template v-if="featureLoadState.failed || slow">
      <small>请检查网络。重新加载前，请先保存正在编辑的内容。</small>
      <div class="async-feature-actions">
        <button type="button" class="mini-btn" @click="reload">重新加载</button>
        <button v-if="featureLoadState.failed" type="button" class="mini-btn secondary" @click="featureLoadState.failed = false">稍后处理</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.async-feature-status { position: fixed; z-index: 80; left: 12px; right: 12px; bottom: max(12px, env(safe-area-inset-bottom)); width: min(420px, calc(100vw - 24px)); margin-inline: auto; display: grid; justify-items: center; gap: 12px; padding: 16px; border: 1px solid var(--line, #cabf9f); border-radius: 12px; box-shadow: 0 4px 20px #0002; box-sizing: border-box; color: var(--text, #17392e); background: var(--panel, #fffaf0); text-align: center; }
.async-feature-status small { max-width: 28em; line-height: 1.6; }
.async-feature-actions { display: flex; gap: 12px; }
</style>
