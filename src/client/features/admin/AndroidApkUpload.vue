<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Upload } from "lucide-vue-next";
import {
  ANDROID_APK_MAX_BYTES, ANDROID_APK_MAX_MIB, ANDROID_APK_MIME, ANDROID_APK_STATUS_URL, ANDROID_APK_UPLOAD_URL,
  type AndroidApkStatus
} from "@shared/androidApk";
import { compactBytes } from "../../time";
import { api } from "../../api";

const fileInput = ref<HTMLInputElement | null>(null);
const status = ref<AndroidApkStatus | null>(null);
const uploadBusy = ref(false);
const message = ref("");

onMounted(async () => {
  uploadBusy.value = true;
  try {
    status.value = await api<AndroidApkStatus>(ANDROID_APK_STATUS_URL);
  } catch (error) {
    message.value = error instanceof Error ? error.message : "无法读取安卓安装包状态";
  } finally {
    uploadBusy.value = false;
  }
});

async function upload(event: Event) {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!/\.apk$/i.test(file.name) || !file.size) {
    message.value = "请选择 APK 文件";
    return;
  }
  if (file.size > ANDROID_APK_MAX_BYTES) {
    message.value = `安装包不能超过 ${ANDROID_APK_MAX_MIB} MiB`;
    return;
  }

  uploadBusy.value = true;
  message.value = "";
  const body = new FormData();
  body.append("file", file);
  try {
    status.value = await api<AndroidApkStatus>(ANDROID_APK_UPLOAD_URL, { method: "POST", body });
    message.value = "安装包已上传，聊天室菜单可以下载";
  } catch (error) {
    message.value = error instanceof Error ? error.message : "安装包上传失败";
  } finally {
    uploadBusy.value = false;
  }
}
</script>

<template>
  <div class="release-update-card">
    <div>
      <b>安卓应用</b>
      <small v-if="status">{{ status.available ? `当前安装包 ${compactBytes(status.size)}，已登录成员可下载` : "尚未上传安装包" }}</small>
      <small>请上传已签名的畅聊吧 APK，最大 {{ ANDROID_APK_MAX_MIB }} MiB。上传成功后立即替换原安装包。</small>
    </div>
    <input ref="fileInput" type="file" :accept="`.apk,${ANDROID_APK_MIME}`" hidden aria-label="选择安卓安装包" @change="upload" />
    <button class="mini-btn secondary" type="button" :disabled="uploadBusy" @click="fileInput?.click()">
      <Upload :size="15" />{{ status?.available ? "更换 APK" : "上传 APK" }}
    </button>
    <p v-if="uploadBusy || message" role="status">{{ uploadBusy ? "处理中…" : message }}</p>
  </div>
</template>
