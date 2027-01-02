<script setup lang="ts">
import { ref } from "vue";
import { Download } from "lucide-vue-next";
import { ANDROID_APK_DOWNLOAD_URL, ANDROID_APK_FILE_NAME, ANDROID_APK_STATUS_URL, type AndroidApkStatus } from "@shared/androidApk";
import { api, authHeaders, getToken } from "../../api";
import AppMenuItem from "../../components/AppMenuItem.vue";
import { fetchBlobWithProgress, saveBlob } from "../files/transfer";
import { androidShell, nativeAction } from "./host";

const emit = defineEmits<{ download: [] }>();
const downloadBusy = ref(false);
const percent = ref<number | null>(null);

async function download() {
  const token = getToken();
  downloadBusy.value = true;
  percent.value = null;
  try {
    const { available } = await api<AndroidApkStatus>(ANDROID_APK_STATUS_URL);
    if (getToken() !== token) return;
    if (!available) {
      window.alert("管理员尚未上传安卓安装包");
      return;
    }
    if (androidShell) {
      if (!window.ChatHost || !navigator.userAgent.includes("ApkDownload/1")) {
        window.alert(`当前客户端不支持保存 APK。请用浏览器打开 ${location.origin}，登录后选择「… → 安卓应用」下载。`);
        return;
      }
      nativeAction("download", { path: ANDROID_APK_DOWNLOAD_URL, name: ANDROID_APK_FILE_NAME });
    } else {
      const blob = await fetchBlobWithProgress(ANDROID_APK_DOWNLOAD_URL, {
        headers: authHeaders(),
        onProgress: progress => { percent.value = progress.percent; }
      });
      if (getToken() !== token) return;
      saveBlob(blob, ANDROID_APK_FILE_NAME);
    }
    emit("download");
  } catch (error) {
    window.alert(error instanceof Error ? error.message : "无法下载安卓安装包");
  } finally {
    downloadBusy.value = false;
  }
}
</script>

<template>
  <AppMenuItem :disabled="downloadBusy" @click="download">
    <Download :size="17" />
    <span>{{ downloadBusy ? (percent === null ? "正在下载…" : `正在下载 ${percent}%`) : "安卓应用" }}</span>
  </AppMenuItem>
</template>
