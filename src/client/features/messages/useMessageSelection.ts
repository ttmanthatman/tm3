import { computed, ref, type ComputedRef, type Ref } from "vue";
import type { MessageDTO } from "@shared/types";
import { MAX_CHAIN_GROUP_SIZE } from "@shared/chainGroups";
import { api } from "../../api";
import { useChatStore } from "../../store";

interface UseMessageSelectionOptions {
  showChatToolsMenu: Ref<boolean>;
  showAdmin: Ref<boolean>;
  adminMsg: Ref<string>;
  pinnedExpanded: Ref<boolean>;
  canPinCurrentChannel: ComputedRef<boolean>;
  restoreChatSurface: () => Promise<void>;
  closeCompetingPrompts: () => void;
  onChainGroupCreated: () => Promise<void>;
}

export function useMessageSelection(options: UseMessageSelectionOptions) {
  const store = useChatStore();
  const messageSelectionMode = ref(false);
  const selectedMessageIds = ref<Set<number>>(new Set());
  const groupingChainsBusy = ref(false);

  const selectableMessages = computed(() => store.messages.filter((message) => message.id > 0));
  const selectedMessageCount = computed(() => selectedMessageIds.value.size);
  const selectedChainCount = computed(() => {
    const selected = selectableMessages.value.filter(message => selectedMessageIds.value.has(message.id));
    if (selected.length !== selectedMessageCount.value || selected.some(message => message.type !== "chain")) return 0;
    return new Set(selected.map(message => message.chainRootId || message.id)).size;
  });
  const visibleMessagesSelected = computed(() => selectableMessages.value.length > 0 && selectableMessages.value.every((message) => selectedMessageIds.value.has(message.id)));

  function toggleMessageSelectionMode() {
    options.showChatToolsMenu.value = false;
    messageSelectionMode.value = !messageSelectionMode.value;
    selectedMessageIds.value = new Set();
    options.closeCompetingPrompts();
  }

  async function startMessageSelectionMode() {
    options.showAdmin.value = false;
    messageSelectionMode.value = true;
    selectedMessageIds.value = new Set();
    await options.restoreChatSurface();
  }

  function toggleMessageSelected(message: MessageDTO) {
    if (message.id <= 0) return;
    const next = new Set(selectedMessageIds.value);
    if (next.has(message.id)) next.delete(message.id);
    else next.add(message.id);
    selectedMessageIds.value = next;
  }

  function toggleVisibleMessageSelection() {
    selectedMessageIds.value = visibleMessagesSelected.value ? new Set() : new Set(selectableMessages.value.map((message) => message.id));
  }

  async function groupSelectedChains() {
    const channelId = store.currentChannelId;
    const selection = selectedMessageIds.value;
    if (!channelId || selectedChainCount.value < 2 || groupingChainsBusy.value) return;
    if (selectedChainCount.value > MAX_CHAIN_GROUP_SIZE) {
      alert(`一张接龙卡最多合并 ${MAX_CHAIN_GROUP_SIZE} 条接龙`);
      return;
    }
    groupingChainsBusy.value = true;
    try {
      const { message } = await api<{ message: MessageDTO | null }>("/api/chains/groups", {
        method: "POST",
        body: JSON.stringify({ channelId, messageIds: [...selection] })
      });
      if (message) store.appendLocalMessage(message);
      if (store.currentChannelId === channelId && selectedMessageIds.value === selection && messageSelectionMode.value) {
        toggleMessageSelectionMode();
        await options.onChainGroupCreated();
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "合并接龙失败");
    } finally {
      groupingChainsBusy.value = false;
    }
  }

  async function deleteSelectedMessages() {
    const ids = [...selectedMessageIds.value];
    if (!ids.length) return;
    if (!confirm(`删除选中的 ${ids.length} 条聊天记录？附件文件也会一并删除。`)) return;
    const result = await api<{ deleted: number }>("/api/admin/messages", {
      method: "DELETE",
      body: JSON.stringify({ ids })
    });
    options.adminMsg.value = `已删除 ${result.deleted} 条聊天记录`;
    selectedMessageIds.value = new Set();
    await store.loadMessages();
  }

  async function pinSelectedMessages() {
    const ids = [...selectedMessageIds.value];
    if (!ids.length || !store.currentChannelId || !options.canPinCurrentChannel.value) return;
    const result = await api<{ pinned: NonNullable<typeof store.pinned> }>(`/api/channels/${store.currentChannelId}/pinned`, {
      method: "POST",
      body: JSON.stringify({ messageIds: ids, active: true })
    });
    store.pinned = result.pinned;
    const ch = store.channels.find((channel) => channel.id === store.currentChannelId);
    if (ch) ch.pinned = result.pinned;
    options.pinnedExpanded.value = true;
    selectedMessageIds.value = new Set();
    messageSelectionMode.value = false;
  }

  return {
    messageSelectionMode,
    selectedMessageIds,
    selectableMessages,
    selectedMessageCount,
    visibleMessagesSelected,
    toggleMessageSelectionMode,
    startMessageSelectionMode,
    toggleMessageSelected,
    toggleVisibleMessageSelection,
    deleteSelectedMessages,
    pinSelectedMessages,
    selectedChainCount,
    groupingChainsBusy,
    groupSelectedChains
  };
}
