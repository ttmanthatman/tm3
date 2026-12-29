<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { BookOpen, FileText, Image as ImageIcon, MessageSquare, Music, Package, RefreshCw } from "lucide-vue-next";
import AppModal from "../../../components/ui/AppModal.vue";
import AppButton from "../../../components/ui/AppButton.vue";
import ConfirmDialog from "../../../components/ui/ConfirmDialog.vue";
import { useStorageManagement } from "./useStorageManagement.js";
import { formatBytes, formatStorageDate, STORAGE_ENTRY_TYPES, type StorageEntryType } from "./storageInventory.js";
import "./storage-layout.css";

const props = defineProps<{
  open: boolean;
  /** 当前账号 id（store.account?.id ?? 0）；0 = 面板完全惰性。 */
  accountId: number;
  /** 频道列表（store.channels），用于频道过滤。 */
  channels: Array<{ id: number; name: string }>;
}>();

const emit = defineEmits<{ close: [] }>();

const {
  canManage,
  inventoryBusy,
  clearingBusy,
  error,
  filters,
  filteredEntries,
  summary,
  selectedCount,
  selectedBytes,
  channelName,
  isSelected,
  toggle,
  selectAllVisible,
  clearSelection,
  toggleType,
  isTypeActive,
  refresh,
  clearSelected
} = useStorageManagement({ accountId: () => props.accountId, channels: () => props.channels });

const confirmOpen = ref(false);

const TYPE_ICONS: Record<StorageEntryType, typeof MessageSquare> = {
  消息: MessageSquare,
  媒体: ImageIcon,
  音乐: Music,
  图书: BookOpen,
  文件: FileText,
  其他: Package
};

const allVisibleSelected = computed(
  () => filteredEntries.value.length > 0 && filteredEntries.value.every((entry) => isSelected(entry.id))
);

const channelFilter = computed({
  get: () => (filters.channelId === undefined ? "" : String(filters.channelId)),
  set: (value: string) => {
    filters.channelId = value === "" ? undefined : Number(value);
  }
});

const sizeFilter = computed({
  get: () => filters.size ?? "all",
  set: (value: string) => {
    filters.size = value as typeof filters.size;
  }
});

const dateFilter = computed({
  get: () => filters.date ?? "all",
  set: (value: string) => {
    filters.date = value as typeof filters.date;
  }
});

watch(
  () => props.open,
  (open) => {
    if (open) {
      clearSelection();
      void refresh();
    }
  },
  { immediate: true }
);

function toggleVisibleSelection() {
  if (allVisibleSelected.value) clearSelection();
  else selectAllVisible();
}

async function onConfirmClear() {
  await clearSelected();
  confirmOpen.value = false;
}

function onRefresh() {
  void refresh();
}
</script>

<template>
  <AppModal :open="open" title="存储管理" size="medium" content-class="android-storage" :busy="inventoryBusy || clearingBusy" @close="emit('close')">
    <template v-if="!canManage">
      <div class="storage-empty">
        <p>存储管理仅畅聊吧 App 内可用。</p>
      </div>
    </template>
    <template v-else>
      <div class="storage-summary">
        <div class="storage-total">
          <strong>{{ formatBytes(summary.totalBytes) }}</strong>
          <span>共 {{ summary.totalCount }} 项</span>
        </div>
        <div class="storage-tiles">
          <div v-for="row in summary.byType" :key="row.type" class="storage-tile">
            <span class="storage-tile-type">{{ row.type }}</span>
            <strong>{{ formatBytes(row.bytes) }}</strong>
          </div>
        </div>
      </div>
      <div class="storage-filters">
        <label class="storage-filter-field">
          <span>频道</span>
          <select v-model="channelFilter" aria-label="按频道筛选">
            <option value="">全部频道</option>
            <option v-for="channel in channels" :key="channel.id" :value="String(channel.id)">{{ channel.name }}</option>
          </select>
        </label>
        <div class="storage-chips" role="group" aria-label="按类型筛选">
          <button
            v-for="type in STORAGE_ENTRY_TYPES"
            :key="type"
            type="button"
            class="storage-chip"
            :class="{ active: isTypeActive(type) }"
            :aria-pressed="isTypeActive(type)"
            @click="toggleType(type)"
          >
            {{ type }}
          </button>
        </div>
        <label class="storage-filter-field">
          <span>大小</span>
          <select v-model="sizeFilter" aria-label="按大小筛选">
            <option value="all">全部大小</option>
            <option value="under1mb">1MB 以下</option>
            <option value="1to10">1MB - 10MB</option>
            <option value="over10">10MB 以上</option>
          </select>
        </label>
        <label class="storage-filter-field">
          <span>日期</span>
          <select v-model="dateFilter" aria-label="按日期筛选">
            <option value="all">全部时间</option>
            <option value="today">今天</option>
            <option value="week">一周内</option>
            <option value="month">一月内</option>
          </select>
        </label>
        <p class="storage-notice">草稿与账号数据受保护，不会被清理</p>
      </div>
      <div class="storage-main">
        <label class="storage-select-all">
          <input
            type="checkbox"
            :checked="allVisibleSelected"
            :disabled="!filteredEntries.length"
            aria-label="全选当前筛选结果"
            @change="toggleVisibleSelection"
          />
          <span>全选当前筛选结果（{{ filteredEntries.length }} 项）</span>
        </label>
        <p v-if="inventoryBusy && !filteredEntries.length" class="storage-empty" role="status">正在读取本机存储…</p>
        <p v-else-if="!filteredEntries.length" class="storage-empty">当前筛选下没有可清理的内容</p>
        <ul v-else class="storage-list">
          <li v-for="entry in filteredEntries" :key="entry.id" class="storage-item">
            <label class="storage-item-row">
              <input type="checkbox" :checked="isSelected(entry.id)" :aria-label="`选中 ${entry.name}`" @change="toggle(entry.id)" />
              <span class="storage-item-icon"><component :is="TYPE_ICONS[entry.type]" :size="16" /></span>
              <span class="storage-item-main">
                <span class="storage-item-name">{{ entry.name }}</span>
                <span class="storage-item-meta">
                  <span class="storage-item-type">{{ entry.type }}</span>
                  <span v-if="entry.channelKnown">· {{ channelName(entry.channelId) }}</span>
                  <span>· {{ formatBytes(entry.bytes) }}</span>
                  <span>· {{ formatStorageDate(entry.date) }}</span>
                </span>
                <span v-if="entry.warn" class="storage-item-warn">应用正在使用的缓存，删除后需重新下载</span>
              </span>
            </label>
          </li>
        </ul>
      </div>
      <footer class="storage-footer">
        <div class="storage-footer-info">
          <strong>已选 {{ selectedCount }} 项 · {{ formatBytes(selectedBytes) }}</strong>
          <span v-if="error" class="storage-error" role="alert">{{ error }}</span>
        </div>
        <div class="storage-footer-actions">
          <AppButton variant="ghost" :disabled="inventoryBusy || clearingBusy" aria-label="刷新存储清单" @click="onRefresh">
            <RefreshCw :size="16" />刷新
          </AppButton>
          <AppButton :disabled="!selectedCount || inventoryBusy || clearingBusy" @click="confirmOpen = true">清理选中</AppButton>
        </div>
      </footer>
    </template>
  </AppModal>
  <ConfirmDialog
    :open="confirmOpen"
    title="确认清理"
    :message="`将删除 ${selectedCount} 项本机缓存，约 ${formatBytes(selectedBytes)}。`"
    detail="清理后对应内容需要重新下载；聊天草稿、录音手写等草稿数据与账号信息不受影响。"
    confirm-text="确认清理"
    danger
    :busy="clearingBusy"
    @close="confirmOpen = false"
    @confirm="onConfirmClear"
  />
</template>
