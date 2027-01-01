<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import AppModal from "../../components/ui/AppModal.vue";
import CalendarWorkspace from "./CalendarWorkspace.vue";
import CalendarReadingSettings from "./CalendarReadingSettings.vue";
import { calendarReadingForDate } from "./calendarReading";
import { useChatStore } from "../../store";
import { api } from "../../api";
import type { CalendarNoticeDTO } from "../../../shared/calendar";
import { READING_PLAN_TITLE, type CalendarReadingPlan, type CalendarReadingState } from "../../../shared/calendarReadingPlan";
import "./calendarTheme.css";
const props = defineProps<{ openPassage: (reference: string) => Promise<void> }>();
const store = useChatStore();
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const channelId = ref<number | null>(null),
  initialDate = ref<string>();
const notices = ref<CalendarNoticeDTO[]>([]),
  readBusy = ref(false),
  error = ref("");
const reading = ref<CalendarReadingState>({ plan: null, dueDate: null });
const readingSettingsOpen = ref(false);
const readingBusy = ref(false);
const readingError = ref("");
const dueReading = computed(() => reading.value.dueDate
  ? calendarReadingForDate(reading.value.plan, reading.value.dueDate)
  : null);
let timer: ReturnType<typeof setInterval> | undefined;
let generation = 0,
  fetching = false;
function open(id: number, date?: string) {
  channelId.value = id;
  initialDate.value = date;
}
defineExpose({ open });
async function refresh() {
  if (!store.account || store.account.isGuest || fetching || readBusy.value || readingBusy.value || document.hidden)
    return;
  const ticket = generation;
  fetching = true;
  try {
    const result = await api<{ notices: CalendarNoticeDTO[]; reading?: CalendarReadingState }>(
      `/api/calendar/notices?timeZone=${encodeURIComponent(timeZone)}`
    );
    if (ticket === generation) {
      notices.value = result.notices;
      if (result.reading) reading.value = result.reading;
      error.value = "";
    }
  } catch (cause) {
    if (ticket === generation && notices.value.length)
      error.value = cause instanceof Error ? cause.message : "提醒读取失败";
  } finally {
    fetching = false;
  }
}
async function acknowledge() {
  if (readBusy.value) return false;
  const ids = notices.value.map((n) => n.id),
    ticket = ++generation;
  readBusy.value = true;
  error.value = "";
  try {
    await api("/api/calendar/notices/read", { method: "POST", body: JSON.stringify({ ids }) });
    if (ticket === generation) notices.value = notices.value.filter((n) => !ids.includes(n.id));
    return ticket === generation;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "确认提醒失败，请重试";
    return false;
  } finally {
    readBusy.value = false;
  }
}
async function view(notice: CalendarNoticeDTO) {
  if (await acknowledge()) open(notice.channelId, notice.occurrenceAt);
}
function configureReading() {
  readingError.value = "";
  readingSettingsOpen.value = true;
}
async function readingAction(action: (isCurrent: () => boolean) => Promise<void>) {
  if (readingBusy.value) return;
  const ticket = ++generation;
  const isCurrent = () => ticket === generation;
  readingBusy.value = true;
  readingError.value = "";
  try {
    await action(isCurrent);
  } catch (cause) {
    if (isCurrent()) readingError.value = cause instanceof Error ? cause.message : "操作失败，请重试";
  } finally {
    readingBusy.value = false;
  }
}
function saveReading(plan: CalendarReadingPlan) {
  return readingAction(async (isCurrent) => {
    const result = await api<CalendarReadingState>("/api/calendar/reading-plan", {
      method: "PUT", body: JSON.stringify(plan)
    });
    if (isCurrent()) {
      reading.value = result;
      readingSettingsOpen.value = false;
    }
  });
}
function readPassage(reference: string) {
  return readingAction(async (isCurrent) => {
    await props.openPassage(reference);
    if (isCurrent()) channelId.value = null;
  });
}
function finishReadingNotice(reference?: string) {
  const date = reading.value.dueDate;
  if (!date) return;
  return readingAction(async (isCurrent) => {
    if (reference) await props.openPassage(reference);
    if (!isCurrent()) return;
    const result = await api<CalendarReadingState>("/api/calendar/reading-plan/read", {
      method: "POST", body: JSON.stringify({ date, timeZone })
    });
    if (isCurrent()) {
      reading.value = result;
      if (reference) channelId.value = null;
    }
  });
}
function foreground() {
  if (!document.hidden) void refresh();
}
watch(
  () => store.account?.id,
  () => {
    generation++;
    notices.value = [];
    reading.value = { plan: null, dueDate: null };
    readingSettingsOpen.value = false;
    readingError.value = "";
    channelId.value = null;
    if (timer) clearInterval(timer);
    if (store.account && !store.account.isGuest) {
      void refresh();
      timer = setInterval(() => {
        void refresh();
      }, 15000);
    }
  },
  { immediate: true }
);
document.addEventListener("visibilitychange", foreground);
onBeforeUnmount(() => {
  generation++;
  if (timer) clearInterval(timer);
  document.removeEventListener("visibilitychange", foreground);
});
</script>
<template>
  <CalendarWorkspace
    v-if="channelId"
    :key="`${channelId}-${initialDate || ''}`"
    :channel-id="channelId"
    :date="initialDate"
    :reading-plan="reading.plan"
    :reading-busy="readingBusy"
    :reading-error="readingSettingsOpen ? '' : readingError"
    @close="channelId = null"
    @configure-reading="configureReading"
    @read-passage="readPassage"
  />
  <Teleport to="body">
    <CalendarReadingSettings
      v-if="readingSettingsOpen"
      :plan="reading.plan"
      :busy="readingBusy"
      :error="readingError"
      @save="saveReading"
      @close="readingSettingsOpen = false; readingError = ''"
    />
    <AppModal
      :open="!!dueReading && !notices.length && !readingSettingsOpen"
      class="calendar-notice-layer"
      content-class="calendar-notice-panel"
      :title="READING_PLAN_TITLE"
      close-label="关闭读经提醒"
      :busy="readingBusy"
      @close="finishReadingNotice()"
    >
      <div v-if="dueReading" class="calendar-notice-list">
        <p>{{ reading.dueDate }} {{ dueReading.label }}</p>
        <div class="calendar-reading-links">
          <button v-for="reference in dueReading.references" :key="reference" type="button"
            class="mini-btn secondary" :disabled="readingBusy" @click="finishReadingNotice(reference)">
            {{ reference }}
          </button>
        </div>
      </div>
      <p v-if="readingError" role="alert" class="error">{{ readingError }}</p>
      <footer class="calendar-notice-actions">
        <button class="primary-btn" type="button" :disabled="readingBusy" @click="finishReadingNotice()">知道了</button>
      </footer>
    </AppModal>
    <AppModal
      :open="notices.length > 0"
      class="calendar-notice-layer"
      content-class="calendar-notice-panel"
      :title="`日程提醒${notices.length > 1 ? `（${notices.length} 条）` : ''}`"
      :busy="readBusy"
      close-label="确认并关闭日程提醒"
      @close="acknowledge"
    >
      <div class="calendar-notice-list">
        <article v-for="notice in notices" :key="notice.id">
          <strong>{{ notice.title }}</strong>
          <p>
            {{
              new Intl.DateTimeFormat("zh-CN", {
                timeZone: notice.timeZone,
                dateStyle: "medium",
                ...(notice.allDay ? {} : { timeStyle: "short" })
              }).format(new Date(notice.occurrenceAt))
            }}{{ notice.allDay ? "（全天）" : "" }} · {{ notice.timeZone }}
          </p>
          <p v-if="notice.description" class="calendar-notice-description">
            {{ notice.description }}
          </p>
          <button class="mini-btn secondary" :disabled="readBusy" @click="view(notice)">
            查看日程
          </button>
        </article>
      </div>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <footer class="calendar-notice-actions">
        <small>私密提醒，仅你可见</small
        ><button class="primary-btn" :disabled="readBusy" @click="acknowledge">
          {{ readBusy ? "正在确认…" : "知道了" }}
        </button>
      </footer>
    </AppModal>
  </Teleport>
</template>
<style scoped>
.calendar-notice-layer {
  z-index: 2100;
}
:deep(.calendar-notice-panel) {
  display: flex;
  flex-direction: column;
  max-height: calc(
    var(--app-height, 100dvh) - 32px - var(--safe-top, 0px) - var(--safe-bottom, 0px)
  );
}
.calendar-notice-list {
  overflow: auto;
  min-height: 0;
  padding: 0 16px;
}
.calendar-notice-list article {
  border-bottom: 1px solid #c6dce2;
  padding: 12px 0;
  overflow-wrap: anywhere;
}
.calendar-notice-list p {
  font-size: 13px;
  color: #57717e;
  line-height: 1.6;
}
.calendar-reading-links {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 0;
}
.calendar-notice-description {
  white-space: pre-wrap;
}
.calendar-notice-actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px;
}
.calendar-notice-actions button:only-child {
  margin-left: auto;
}
.calendar-notice-actions small {
  color: #57717e;
}
</style>
