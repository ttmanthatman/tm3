<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Link2, Upload } from "lucide-vue-next";
import { VIDEO_WALL_TITLE_LIMIT, VIDEO_WALL_UPLOAD_LIMIT, type VideoWallEntry } from "@shared/videoWall";
import { api } from "../../api";

const emit = defineEmits<{ close: []; saved: [VideoWallEntry]; busy: [boolean] }>();
const mode = ref<"link" | "file">("link");
const titleInput = ref<HTMLInputElement | null>(null);
const title = ref("");
const url = ref("");
const file = ref<File>();
const error = ref("");
const saveBusy = ref(false);
let requestId: string | undefined;
let request: AbortController | undefined;

onMounted(() => titleInput.value?.focus());
onBeforeUnmount(() => request?.abort());

function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  file.value = input.files?.[0];
  requestId = undefined;
  error.value = "";
}

async function save() {
  if (saveBusy.value) return;
  const name = title.value.trim();
  const video = file.value;
  error.value = "";
  if (!name) {
    error.value = "请输入视频标题";
    return;
  }
  if (mode.value === "file" && (!video || video.size > VIDEO_WALL_UPLOAD_LIMIT)) {
    error.value = video ? "视频文件不能超过 1 GB" : "请选择视频文件";
    return;
  }

  const controller = new AbortController();
  request = controller;
  saveBusy.value = true;
  emit("busy", true);
  let entry: VideoWallEntry | undefined;
  try {
    if (mode.value === "link") {
      ({ entry } = await api<{ entry: VideoWallEntry }>("/api/admin/video-wall/link", {
        method: "POST", signal: controller.signal, body: JSON.stringify({ title: name, url: url.value.trim() })
      }));
    } else if (video) {
      requestId ??= crypto.randomUUID();
      const form = new FormData();
      form.append("title", name);
      form.append("video", video);
      ({ entry } = await api<{ entry: VideoWallEntry }>(`/api/admin/video-wall/upload/${requestId}`, {
        method: "PUT", signal: controller.signal, body: form
      }));
    }
  } catch (cause) {
    if (!controller.signal.aborted) error.value = cause instanceof Error ? cause.message : "无法添加视频，请重试";
  } finally {
    request = undefined;
    saveBusy.value = false;
    emit("busy", false);
  }
  if (entry) emit("saved", entry);
}
</script>

<template>
  <form class="video-form" :aria-busy="saveBusy" @submit.prevent="save">
    <h2>添加视频</h2>
    <fieldset :disabled="saveBusy">
      <legend class="sr-only">添加方式</legend>
      <div class="video-form-methods">
        <label :class="{ selected: mode === 'link' }"><input v-model="mode" type="radio" name="video-wall-mode" value="link" @change="error = ''" /><Link2 :size="17" />视频链接</label>
        <label :class="{ selected: mode === 'file' }"><input v-model="mode" type="radio" name="video-wall-mode" value="file" @change="error = ''" /><Upload :size="17" />上传文件</label>
      </div>
      <label class="video-form-field">视频标题<input ref="titleInput" v-model="title" required :maxlength="VIDEO_WALL_TITLE_LIMIT" /></label>
      <label v-show="mode === 'link'" class="video-form-field">视频链接
        <input v-model="url" type="url" inputmode="url" placeholder="https://" :required="mode === 'link'" maxlength="2048" />
        <small>YouTube 可站内播放，其他链接在原站打开。</small>
      </label>
      <label v-show="mode === 'file'" class="video-form-field">视频文件
        <input type="file" accept=".mp4,.webm,video/mp4,video/webm" :required="mode === 'file'" @change="chooseFile" />
        <small>MP4 或 WebM，最多 1 GB。</small>
      </label>
    </fieldset>
    <p v-if="error" class="video-form-error" role="alert">{{ error }}</p>
    <div class="video-form-actions">
      <button type="button" class="video-wall-button" :disabled="saveBusy" @click="emit('close')">取消</button>
      <button type="submit" class="video-wall-button primary" :disabled="saveBusy">{{ saveBusy ? (mode === 'file' ? '正在上传…' : '正在保存…') : '添加到视频墙' }}</button>
    </div>
  </form>
</template>

<style scoped>
.video-form { width: min(510px, 100%); margin: 8px auto 28px; }
.video-form h2 { margin: 0 0 22px; font-size: 24px; }
.video-form fieldset { display: grid; gap: 18px; min-width: 0; margin: 0; padding: 0; border: 0; }
.video-form-methods { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.video-form-methods label {
  display: flex; justify-content: center; align-items: center; gap: 7px; min-height: 43px;
  padding: 7px; border: 1px solid var(--wall-edge); border-radius: 8px; color: var(--wall-muted); cursor: pointer;
}
.video-form-methods label.selected { color: var(--wall-accent); border-color: var(--wall-accent); }
.video-form-methods input { accent-color: var(--wall-accent); margin: 0; }
.video-form-field { display: grid; gap: 6px; min-width: 0; font-size: 14px; }
.video-form-field input {
  width: 100%; min-height: 44px; min-width: 0; border-radius: 7px; border: 1px solid var(--wall-edge);
  background: var(--wall-screen); color: var(--wall-text); padding: 9px 11px; font: inherit;
}
.video-form-field small { color: var(--wall-muted); }
.video-form-error { color: #ffad9e; font-size: 14px; }
.video-form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 22px; }
</style>
