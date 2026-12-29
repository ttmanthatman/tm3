<script setup lang="ts">
import { ref } from "vue";
import { api } from "../../api";

const url = "/api/admin/android/migration";
const origins = ref<string[]>([]);
const next = ref("");
const message = ref("");
const busy = ref(false);
async function request(save = false) {
  if (busy.value || (save && !window.confirm(next.value ? "向安卓客户端发布新地址 " + next.value + "？" : "停止发布新地址？"))) return;
  busy.value = true;
  message.value = "";
  try {
    const result = await api<{ next: string; origins?: string[] }>(url, save ? { method: "PUT", body: JSON.stringify({ next: next.value }) } : {});
    next.value = result.next;
    if (result.origins) origins.value = result.origins;
    if (save) message.value = next.value ? "已发布新地址" : "已停止发布";
    else if (!origins.value.length) message.value = "请先配置服务器身份密钥和可信域名。";
  } catch (error) {
    message.value = error instanceof Error ? error.message : "操作失败";
  } finally { busy.value = false; }
}
</script>
<template>
  <div class="release-update-card">
    <b>畅聊吧 · 服务器换址</b>
    <button class="mini-btn" :disabled="busy" @click="request()">读取可信地址</button>
    <div v-if="origins.length" class="release-update-actions">
      <select v-model="next" aria-label="发布给安卓客户端的新地址">
        <option value="">停止发布</option>
        <option v-for="origin in origins" :key="origin" :value="origin">{{ origin }}</option>
      </select>
      <button class="mini-btn" :disabled="busy" @click="request(true)">保存</button>
    </div>
    <p role="status">{{ message }}</p>
  </div>
</template>
