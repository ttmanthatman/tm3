<script setup lang="ts">
import { watch } from "vue";
import { useChatStore } from "../../store";
import { randomId } from "../../randomId";
import type { MessageSendResult } from "../../messageSending";
import type { UploadFileOptions } from "../uploads/useUploads";
import { isEligibleShareChannel, type ShareSendPlan } from "./share/shareIntake";
import { useShareIntake } from "./share/useShareIntake";
import SharePanel from "./share/SharePanel.vue";

const props = defineProps<{
  selectChannel: (id: number) => Promise<void>;
  send: (payload: unknown) => Promise<MessageSendResult>;
  upload: (file: File, options: UploadFileOptions) => Promise<{ success: boolean; skipped: boolean }>;
}>();
const store = useChatStore();
const { shareOpen, sharePayload, shareBusy, shareError, shareResult, submitShare, closeShare } = useShareIntake();
watch(() => store.account?.id, (id, previous) => {
  if (previous && previous !== id) closeShare();
});

function confirm(plan: ShareSendPlan) {
  const account = store.account?.id;
  function verifyTarget() {
    const channel = store.channels.find(row => row.id === plan.channelId);
    if (!account || store.account?.id !== account || !isEligibleShareChannel(channel)) {
      throw new Error("账号或频道已变化，请重新分享");
    }
  }
  return submitShare(plan, {
    async selectChannel(id) {
      verifyTarget();
      await props.selectChannel(id);
      if (store.currentChannelId !== id) throw new Error("未能进入所选频道");
    },
    sendText(payload) {
      verifyTarget();
      return props.send(payload);
    },
    async uploadFiles(files) {
      for (const [index, file] of files.entries()) {
        verifyTarget();
        const result = await props.upload(file, {
          channelId: plan.channelId, clientRequestId: randomId(), suppressAlert: true
        });
        if (!result.success || result.skipped) throw new Error(`已发送 ${index} 个文件，未发送「${file.name}」及后续文件`);
      }
    }
  });
}
</script>

<template>
  <SharePanel :open="shareOpen" :payload="sharePayload" :channels="store.channels"
    :account-id="store.account?.id || 0" :busy="shareBusy" :error="shareError" :result="shareResult"
    @close="closeShare" @confirm="confirm" />
</template>
