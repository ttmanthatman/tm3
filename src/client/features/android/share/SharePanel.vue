<script setup lang="ts">
import "./share.css";
import { computed, nextTick, ref, watch } from "vue";
import AppModal from "../../../components/ui/AppModal.vue";
import type { ChannelDTO } from "@shared/types";
import {
  buildShareSendPlan,
  formatShareFileSize,
  isEligibleShareChannel,
  mapShareChipDetail,
  mapShareChipLabel,
  pickDefaultShareChannel,
  recognizeMapShare,
  type MapShareInfo,
  type SharePayload,
  type ShareSendOutcome,
  type ShareSendPlan
} from "./shareIntake.js";

const props = withDefaults(
  defineProps<{
    open: boolean;
    payload: SharePayload | null;
    channels: ChannelDTO[];
    accountId: number;
    busy?: boolean;
    error?: string;
    result?: ShareSendOutcome | null;
  }>(),
  { busy: false, error: "", result: null }
);

const emit = defineEmits<{ close: []; confirm: [plan: ShareSendPlan] }>();

const thumbnails = ref<string[]>([]);
watch(() => props.payload, (payload, _previous, onCleanup) => {
  const urls = payload?.files.map(file => /^image\/(png|jpeg|gif|webp|avif)$/i.test(file.type)
    ? URL.createObjectURL(file) : "") ?? [];
  thumbnails.value = urls;
  onCleanup(() => urls.forEach(url => { if (url) URL.revokeObjectURL(url); }));
}, { immediate: true });

const channelQuery = ref("");
const selectedChannelId = ref(0);
// main=预览+选频道；confirm=确认发送；result 由 props.result 驱动（发送完成后展示）。
const step = ref<"main" | "confirm">("main");
const localError = ref("");

const view = computed<"main" | "confirm" | "result">(() => (props.result ? "result" : step.value));
const eligibleChannels = computed(() =>
  props.channels.filter((channel) => isEligibleShareChannel(channel))
);
const filteredChannels = computed(() => {
  const query = channelQuery.value.trim().toLowerCase();
  if (!query) return eligibleChannels.value;
  return eligibleChannels.value.filter((channel) =>
    `${channel.name}\n${channel.description}`.toLowerCase().includes(query)
  );
});
const selectedChannel = computed(
  () => eligibleChannels.value.find((channel) => channel.id === selectedChannelId.value) ?? null
);
const mapInfo = computed<MapShareInfo | null>(() =>
  props.payload?.text ? recognizeMapShare(props.payload.text) : null
);
const summaryLine = computed(() => {
  const payload = props.payload;
  if (!payload) return "";
  const parts: string[] = [];
  if (payload.text) parts.push(`文字 ${payload.text.length} 字`);
  if (payload.files.length) parts.push(`文件 ${payload.files.length} 个`);
  if (mapInfo.value) parts.push("含地图位置");
  return parts.join(" · ");
});

const resultLines = computed(() => {
  const result = props.result;
  const payload = props.payload;
  if (!result) return [] as string[];
  const lines: string[] = [];
  if (payload?.text) lines.push(result.textSent ? "文字已发送" : "文字未发送");
  if (payload?.files.length) lines.push(result.filesUploaded ? "文件已上传" : "文件未上传");
  if (!lines.length) lines.push(result.error ? "分享未发送" : "分享已发送");
  return lines;
});

// 最近一次成功确认的频道按账号记忆（accountId 为 0 时不读写）。
const LAST_CHANNEL_KEY_PREFIX = "team-chat-share-last-channel-";

function readRememberedChannelId(): number {
  if (props.accountId <= 0) return 0;
  const raw = window.localStorage.getItem(`${LAST_CHANNEL_KEY_PREFIX}${props.accountId}`);
  const id = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function rememberChannel(channelId: number) {
  if (props.accountId <= 0) return;
  window.localStorage.setItem(`${LAST_CHANNEL_KEY_PREFIX}${props.accountId}`, String(channelId));
}

// 新分享到达（打开面板或面板已开时替换 payload）→ 回到第 1 步「内容预览」。
function resetForNewShare() {
  step.value = "main";
  localError.value = "";
  channelQuery.value = "";
  selectedChannelId.value =
    pickDefaultShareChannel(props.channels, readRememberedChannelId())?.id ?? 0;
}

watch(
  () => props.open,
  (open) => {
    if (open) resetForNewShare();
  }
);

watch(
  () => props.payload,
  () => {
    if (props.open) resetForNewShare();
  }
);

// 频道列表异步到达或变化时，若尚未选中则补默认值。
watch(
  () => props.channels,
  () => {
    if (!props.open || props.result || selectedChannel.value) return;
    selectedChannelId.value =
      pickDefaultShareChannel(props.channels, readRememberedChannelId())?.id ?? 0;
  }
);

// 步骤切换时把焦点带到标题，保证读屏与键盘用户感知上下文变化。
const headingRef = ref<HTMLElement | null>(null);
watch(view, async (current) => {
  if (!props.open || current === "main") return;
  await nextTick();
  headingRef.value?.focus();
});

function requestConfirm() {
  if (!props.payload || !selectedChannel.value || props.busy) return;
  localError.value = "";
  try {
    buildShareSendPlan(props.payload, selectedChannelId.value, props.channels);
    step.value = "confirm";
  } catch (error) {
    localError.value = error instanceof Error ? error.message : "无法发送到该频道";
  }
}

function cancelConfirm() {
  if (props.busy) return;
  step.value = "main";
}

function confirmSend() {
  if (!props.payload || props.busy) return;
  localError.value = "";
  let plan: ShareSendPlan;
  try {
    plan = buildShareSendPlan(props.payload, selectedChannelId.value, props.channels);
  } catch (error) {
    localError.value = error instanceof Error ? error.message : "无法发送到该频道";
    step.value = "main";
    return;
  }
  rememberChannel(plan.channelId);
  emit("confirm", plan);
}
</script>

<template>
  <AppModal
    :open="open"
    title="分享到聊天室"
    :busy="busy"
    content-class="share-panel-modal"
    close-label="关闭"
    @close="emit('close')"
  >
    <div v-if="view === 'main'" class="share-preview-zone">
      <h3 class="share-zone-title">内容预览</h3>
      <template v-if="payload">
        <p v-if="payload.text" class="share-text" tabindex="0">{{ payload.text }}</p>
        <p v-if="mapInfo" class="share-chip">
          <strong>{{ mapShareChipLabel(mapInfo) }}</strong>
          <small v-if="mapShareChipDetail(mapInfo)">{{ mapShareChipDetail(mapInfo) }}</small>
        </p>
        <ul v-if="payload.files.length" class="share-files" aria-label="分享的文件">
          <li
            v-for="(file, index) in payload.files"
            :key="`${file.name}-${index}`"
            class="share-file-chip"
          >
            <img v-if="thumbnails[index]" :src="thumbnails[index]" width="64" height="64"
              style="object-fit: contain; border-radius: 8px" alt="" />
            <span class="share-file-name">{{ file.name }}</span>
            <small class="share-file-meta"
              >{{ formatShareFileSize(file.size) }}{{ file.type ? ` · ${file.type}` : "" }}</small
            >
          </li>
        </ul>
        <p v-if="!payload.text && !payload.files.length" class="share-empty">分享内容为空</p>
      </template>
    </div>

    <div v-if="view === 'main'" class="share-channel-zone">
      <h3 class="share-zone-title">
        <label for="share-channel-search">选择频道</label>
      </h3>
      <div class="share-search">
        <input
          id="share-channel-search"
          v-model="channelQuery"
          type="search"
          placeholder="搜索频道"
          aria-label="搜索频道"
          autocomplete="off"
        />
      </div>
      <ul v-if="filteredChannels.length" class="share-channel-list" aria-label="频道列表">
        <li v-for="channel in filteredChannels" :key="channel.id">
          <button
            type="button"
            class="share-channel-item"
            :class="{ selected: channel.id === selectedChannelId }"
            :aria-pressed="channel.id === selectedChannelId"
            @click="selectedChannelId = channel.id"
          >
            <span class="share-channel-name">#{{ channel.name }}</span>
            <small class="share-channel-meta">{{
              channel.description || (channel.kind === "direct" ? "私聊" : "频道")
            }}</small>
          </button>
        </li>
      </ul>
      <p v-else class="share-empty">没有符合条件的频道</p>
    </div>

    <div v-else-if="view === 'confirm'" class="share-body">
      <h3 ref="headingRef" class="share-zone-title" tabindex="-1">确认发送</h3>
      <p class="share-confirm-target">
        将发送到 <strong>#{{ selectedChannel?.name }}</strong>
      </p>
      <p v-if="summaryLine" class="share-confirm-summary">{{ summaryLine }}</p>
      <p v-if="error || localError" role="alert" class="share-error">{{ error || localError }}</p>
    </div>

    <div v-else class="share-body">
      <h3 ref="headingRef" class="share-zone-title" tabindex="-1">
        {{ result?.error ? "发送结果" : "分享已发送" }}
      </h3>
      <p v-if="result?.error" role="alert" class="share-error">{{ result.error }}</p>
      <ul class="share-result-lines">
        <li v-for="line in resultLines" :key="line">{{ line }}</li>
      </ul>
    </div>

    <footer class="share-footer">
      <p v-if="view === 'main' && (error || localError)" role="alert" class="share-error">
        {{ error || localError }}
      </p>
      <div class="share-actions">
        <template v-if="view === 'main'">
          <button
            type="button"
            class="primary-btn"
            :disabled="!selectedChannel || busy || !payload"
            @click="requestConfirm"
          >
            {{ busy ? "发送中…" : "发送" }}
          </button>
        </template>
        <template v-else-if="view === 'confirm'">
          <button type="button" class="mini-btn secondary" :disabled="busy" @click="cancelConfirm">
            取消
          </button>
          <button type="button" class="primary-btn" :disabled="busy" @click="confirmSend">
            {{ busy ? "发送中…" : "确认发送" }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="primary-btn" @click="emit('close')">关闭</button>
        </template>
      </div>
    </footer>
  </AppModal>
</template>
