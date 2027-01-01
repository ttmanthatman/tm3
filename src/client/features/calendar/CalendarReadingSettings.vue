<script setup lang="ts">
import { ref } from "vue";
import AppModal from "../../components/ui/AppModal.vue";
import { defaultCalendarReadingPlan, READING_PLAN_TITLE, type CalendarReadingPlan } from "../../../shared/calendarReadingPlan";

const props = defineProps<{ plan: CalendarReadingPlan | null; busy: boolean; error: string }>();
const emit = defineEmits<{ save: [plan: CalendarReadingPlan]; close: [] }>();
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const draft = ref<CalendarReadingPlan>(props.plan ? { ...props.plan } : defaultCalendarReadingPlan(timeZone));
</script>

<template>
  <AppModal open :title="READING_PLAN_TITLE" :busy="busy" class="calendar-overlay reading-settings" @close="emit('close')">
    <form class="reading-settings-form" @submit.prevent="emit('save', { ...draft })">
      <label>开始日期 <input v-model="draft.startDate" type="date" required :disabled="busy" /></label>
      <label>起始篇目
        <select v-model="draft.startPart" :disabled="busy">
          <option value="lower">下篇（365 天）</option>
          <option value="upper">上篇（365 天）</option>
        </select>
      </label>
      <label class="reading-reminders"><input v-model="draft.remindersEnabled" type="checkbox" :disabled="busy" /> 每天弹出读经提醒</label>
      <label v-if="draft.remindersEnabled">提醒时间
        <input v-model="draft.reminderTime" type="time" required :disabled="busy" />
        <small>{{ draft.timeZone }}</small>
      </label>
      <small>
        计划来源
        <a href="https://wd.bible/plan/detail/139" target="_blank" rel="noopener">微读圣经上篇</a> ·
        <a href="https://wd.bible/plan/detail/138" target="_blank" rel="noopener">微读圣经下篇</a>
      </small>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="primary-btn" :disabled="busy">{{ busy ? "正在保存…" : "保存计划" }}</button>
    </form>
  </AppModal>
</template>

<style scoped>
.reading-settings {
  z-index: 2001;
}
.reading-settings-form {
  display: grid;
  gap: 12px;
  overflow: auto;
  padding: 16px;
}
.reading-settings-form label {
  display: grid;
  gap: 4px;
}
.reading-settings-form .reading-reminders {
  display: flex;
  align-items: center;
  gap: 8px;
}
.reading-settings-form input:not([type="checkbox"]),
.reading-settings-form select {
  min-width: 0;
  padding: 8px;
  border: 1px solid #bfd5df;
  border-radius: 7px;
  background: #f5fcff;
  color: #304f60;
  font: inherit;
}
.reading-settings-form button {
  justify-self: end;
}
</style>
