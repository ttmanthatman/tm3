<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { AudiobookAdminStatus, AudiobookImportPreview } from "@shared/audiobook";
import AppModal from "../../components/ui/AppModal.vue";
import { api, authHeaders } from "../../api";
import { fetchBlobWithProgress, saveBlob } from "../files/transfer";

const props = defineProps<{ book: { id: number; title: string } }>();
const emit = defineEmits<{ close: [] }>();
const path = computed(() => `/api/admin/books/${props.book.id}/audiobook`);
const input = ref<HTMLInputElement | null>(null);
const transferBusy = ref(false);
const notice = ref("");
const error = ref("");
const status = ref<AudiobookAdminStatus | null>(null);
const preview = ref<AudiobookImportPreview | null>(null);
const selectedName = ref("");
let controller: AbortController | null = null;

async function refresh(signal?: AbortSignal) {
  status.value = await api<AudiobookAdminStatus>(path.value, { signal });
}

async function transfer(run: (signal: AbortSignal) => Promise<void>) {
  if (transferBusy.value) return;
  const task = new AbortController();
  controller = task;
  transferBusy.value = true;
  error.value = "";
  notice.value = "";
  try { await run(task.signal); }
  catch (cause) {
    if (!task.signal.aborted) error.value = cause instanceof Error ? cause.message : "有声书传输失败";
  } finally {
    controller = null;
    transferBusy.value = false;
  }
}

async function discard(signal?: AbortSignal) {
  if (!preview.value) return;
  await api(`${path.value}/preview/${preview.value.token}`, { method: "DELETE", signal });
  preview.value = null;
  selectedName.value = "";
}

function importFile(event: Event) {
  const control = event.target as HTMLInputElement;
  const file = control.files?.[0];
  control.value = "";
  if (!file) return;
  void transfer(async (signal) => {
    await discard(signal);
    const form = new FormData();
    form.append("file", file);
    const result = await api<AudiobookImportPreview>(`${path.value}/preview`, { method: "POST", body: form, signal });
    selectedName.value = file.name;
    preview.value = result;
  });
}

function bind() {
  const candidate = preview.value;
  if (!candidate) return;
  void transfer(async (signal) => {
    const result = await api<{ clips: number; segments: number }>(`${path.value}/bind`, {
      method: "POST", body: JSON.stringify({ token: candidate.token }), signal
    });
    preview.value = null;
    selectedName.value = "";
    notice.value = `已绑定《${props.book.title}》，${result.segments} 个片段可供按需播放，导入了 ${result.clips} 段已有音频。`;
    await refresh(signal);
  });
}

function exportFile() {
  void transfer(async (signal) => {
    const blob = await fetchBlobWithProgress(`${path.value}/export`, {
      headers: authHeaders(), signal,
      onProgress: ({ loaded }) => { notice.value = `已接收 ${(loaded / 1024 / 1024).toFixed(1)} MB…`; }
    });
    saveBlob(blob, `audiobook-${props.book.id}.zip`);
    notice.value = "有声书导出完成。";
  });
}

onMounted(() => { void transfer(signal => refresh(signal)); });
onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <AppModal :open="true" :title="`《${book.title}》有声书`" :busy="transferBusy" @close="emit('close')">
    <div class="audiobook-transfer">
      <template v-if="status">
        <p v-if="status.ready">已绑定有声书文本，共 {{ status.sections }} 节、{{ status.segments }} 个片段，已缓存 {{ status.cachedClips }} 段音频。</p>
        <p v-else>这本书还没有绑定有声书文本。</p>
        <p v-if="status.ready && !status.synthesisEnabled">新音频合成暂不可用。请检查书架上的单本设置与 AI 设置里的语音合成总开关。已有音频仍可播放。</p>
      </template>
      <p>上传这本书的预处理 JSON，或包含已有音频的 ZIP。校验通过后可确认绑定。</p>
      <input ref="input" type="file" accept=".zip,.json,application/zip,application/json" hidden @change="importFile" />
      <div class="audiobook-transfer-buttons">
        <button class="mini-btn" type="button" :disabled="transferBusy" @click="input?.click()">选择有声书文件</button>
        <button class="mini-btn" type="button" :disabled="transferBusy || !status?.ready" @click="exportFile">导出有声书</button>
        <button v-if="transferBusy" class="mini-btn" type="button" @click="controller?.abort()">取消传输</button>
      </div>
      <section v-if="preview" class="audiobook-binding-preview" aria-label="有声书绑定预览">
        <strong>已与《{{ book.title }}》原文版本匹配</strong>
        <p>{{ selectedName }}</p>
        <dl>
          <dt>可朗读内容</dt><dd>{{ preview.sections }} 节，{{ preview.segments }} 个片段</dd>
          <dt>正文字符</dt><dd>{{ preview.characters.toLocaleString() }}</dd>
          <dt>已有音频</dt><dd>{{ preview.clips }} 段{{ preview.voices.length ? ` · ${preview.voices.join("、")}` : "" }}</dd>
        </dl>
        <p v-if="preview.replacing">将更新当前朗读文本。已有音频按原文和音色校验后复用。</p>
        <p v-else-if="!preview.clips">绑定后，可在书架上为这本书开启语音合成。</p>
        <div class="audiobook-transfer-buttons">
          <button class="primary-btn" type="button" :disabled="transferBusy" @click="bind">确认绑定到这本书</button>
          <button class="mini-btn" type="button" :disabled="transferBusy" @click="transfer(signal => discard(signal))">取消导入</button>
        </div>
      </section>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="notice || transferBusy" role="status">{{ notice || "正在校验和传输…" }}</p>
    </div>
  </AppModal>
</template>

<style scoped>
.audiobook-transfer { padding: 0 16px 16px; overflow-wrap: anywhere; }
.audiobook-transfer-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.audiobook-binding-preview { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); }
.audiobook-binding-preview dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 16px; }
.audiobook-binding-preview dd { margin: 0; }
</style>
