<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { ThemeStylesStatus } from "@shared/themeStyles";
import { api } from "../../api";

const props = defineProps<{ branch: string; commit: string; disabled: boolean }>();
const status = ref<ThemeStylesStatus | null>(null);
const busy = ref(false);
const message = ref("");
const error = ref("");

async function load() {
  try { status.value = await api<ThemeStylesStatus>("/api/admin/theme-styles"); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "读取样式状态失败"; }
}
onMounted(load);

async function apply(reset = false) {
  if (busy.value || props.disabled) return;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    status.value = await api<ThemeStylesStatus>(`/api/admin/theme-styles/${reset ? "reset" : "update"}`, {
      method: "POST",
      body: JSON.stringify(reset ? {} : { branch: props.branch || undefined, commit: props.commit || undefined })
    });
    message.value = reset ? "已恢复随应用发布的样式" : "样式已更新，在线页面正在自动应用";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "样式更新失败";
  } finally { busy.value = false; }
}
</script>

<template>
  <div class="release-update-card" aria-label="样式热更新">
    <div>
      <b>样式热更新</b>
      <small>更新所选提交中的圣诞主题样式，在线生效。应用代码有变更时需使用完整更新。</small>
      <small>{{ status?.commit ? `当前样式 ${status.commit.slice(0, 7)}` : "当前使用随应用发布的样式" }}</small>
    </div>
    <div class="release-update-actions">
      <button class="mini-btn" :disabled="busy || disabled" @click="apply()">{{ busy ? "处理中…" : "热更新样式" }}</button>
      <button class="mini-btn secondary" :disabled="busy || disabled || !status?.commit" @click="apply(true)">恢复原样式</button>
    </div>
    <small v-if="message" role="status">{{ message }}</small>
    <small v-if="error" role="alert">{{ error }}</small>
  </div>
</template>
