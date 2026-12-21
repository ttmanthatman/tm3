<script setup lang="ts">
import { computed } from "vue";
import type { MessageDTO } from "@shared/types";
import { escapeHtmlText, renderMarkdownToHtml } from "../messages/messageRendering";
import { renderWechatEmojiHtml } from "../messages/wechatEmojiHtml";
import { chainPayload } from "./chain";

const props = defineProps<{ message: MessageDTO }>();
const payload = computed(() => chainPayload(props.message));
const markdown = computed(() => payload.value.bodyFormat === "markdown");
const html = computed(() => {
  const body = payload.value.body || "";
  return renderWechatEmojiHtml(markdown.value ? renderMarkdownToHtml(body) : escapeHtmlText(body));
});
</script>

<template>
  <div v-if="payload.body" class="chain-body message-text" :class="{ 'markdown-render': markdown }" v-html="html"></div>
</template>

<style scoped>
.chain-body {
  min-width: 0;
  overflow-wrap: anywhere;
}

.chain-body.markdown-render {
  overflow-x: auto;
}
</style>
