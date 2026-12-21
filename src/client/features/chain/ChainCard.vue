<script setup lang="ts">
import { computed } from "vue";
import { BookOpen } from "lucide-vue-next";
import type { MessageDTO } from "@shared/types";
import { chainTopicRichTextSegments, messageBibleReferenceScope } from "../messages/messageRendering";
import { chainEnded, chainParticipantProject, chainPayload, chainRequiresSelection, type ChainBibleBindings } from "./chain";
import ChainBody from "./ChainBody.vue";

const props = defineProps<{ message: MessageDTO; bible: ChainBibleBindings; referenceScope?: string }>();
const emit = defineEmits<{ join: [message: MessageDTO, event: MouseEvent] }>();
const payload = computed(() => chainPayload(props.message));
const scope = computed(() => props.referenceScope ?? messageBibleReferenceScope(props.message, "chain"));
</script>

<template>
  <div class="chain-card" :class="{ ended: chainEnded(message) }">
    <h3 class="bible-rich-text">
      <template v-for="segment in chainTopicRichTextSegments(message)" :key="segment.key">
        <span v-if="segment.kind === 'html'" v-html="segment.html"></span>
        <span v-else class="inline-bible-reference" :class="segment.className" @click.stop>
          <button class="inline-bible-btn" type="button" @click.stop="bible.toggleBibleReference(scope, segment.reference)">
            <BookOpen :size="13" />{{ segment.reference }}
          </button>
          <span v-if="bible.isBibleReferenceExpanded(scope, segment.reference)" class="inline-bible-popover">
            <span v-if="bible.isBibleReferenceBusy(scope, segment.reference)" class="inline-bible-empty">正在查找经文...</span>
            <template v-else-if="bible.bibleReferenceLookup(scope, segment.reference)?.verses.length">
              <small>{{ bible.bibleReferenceLookup(scope, segment.reference)?.translation }}</small>
              <span class="inline-bible-passage"><span class="inline-bible-body">{{ bible.formatBibleLookup(bible.bibleReferenceLookup(scope, segment.reference), segment.reference) }}</span><button class="inline-bible-reader-link" type="button" title="在圣经中阅读" aria-label="在圣经中阅读并高亮这处经文" @click.stop="bible.openBibleReferenceInWorkspace(scope, segment.reference)"><BookOpen :size="15" /></button></span>
            </template>
            <span v-else class="inline-bible-empty">暂时找不到这处经文</span>
          </span>
        </span>
      </template>
    </h3>
    <ChainBody :message="message" />
    <small v-if="chainRequiresSelection(message)" class="chain-option-summary">
      参与时需选择：{{ payload.participation?.options.map((option) => option.label).join('、') }}、其他
    </small>
    <ol>
      <li v-for="(p, idx) in payload.participants" :key="idx">
        <span>{{ idx + 1 }}. {{ p.name }}</span>
        <small v-if="chainParticipantProject(p)">{{ chainParticipantProject(p) }}</small>
      </li>
    </ol>
    <small v-if="chainEnded(message)" class="chain-ended-meta">
      {{ payload.ended?.byName }} 已终止此接龙
    </small>
    <button v-else class="mini-btn" @click.stop="emit('join', message, $event)">参与接龙</button>
    <span v-if="chainEnded(message)" class="chain-ended-stamp" role="img" aria-label="已结束">
      <img src="/images/chain-ended-stamp.webp" alt="" />
    </span>
  </div>
</template>
