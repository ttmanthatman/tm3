<script setup lang="ts">
import { Headphones, Pause, Play } from "lucide-vue-next";
import type { BookNarrationShare } from "@shared/bookNarration";
import BookShareCover from "./BookShareCover.vue";

defineProps<{ narration: BookNarrationShare; playing: boolean }>();
defineEmits<{ toggle: [] }>();
</script>

<template>
  <div class="book-narration-share">
    <p v-if="narration.comment" class="book-narration-comment">{{ narration.comment }}</p>
    <button type="button" class="book-narration-card" :aria-label="`${playing ? '暂停' : '听'}《${narration.title}》解说`"
      @click.stop="$emit('toggle')">
      <BookShareCover :book-id="narration.bookId" :title="narration.title" />
      <span class="book-narration-text">
        <small><Headphones :size="13" /> 图书解说</small>
        <strong>{{ narration.title }}</strong>
        <span v-if="narration.author">{{ narration.author }}</span>
      </span>
      <span class="book-narration-play" aria-hidden="true"><Pause v-if="playing" :size="18" /><Play v-else :size="18" /></span>
    </button>
  </div>
</template>

<style scoped>
.book-narration-share { width: min(100%, 22rem); }
.book-narration-comment { margin: 0 0 .45rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.book-narration-card {
  display: grid; align-items: center; grid-template-columns: 3rem minmax(0, 1fr) 2.5rem; gap: .7rem;
  width: 100%; padding: .65rem; border: 1px solid var(--line); border-radius: .85rem;
  background: var(--surface, #fff8eb); color: var(--text, #37291d); font: inherit; text-align: left; cursor: pointer;
}
.book-narration-card :deep(.book-share-cover) { height: auto; aspect-ratio: 2 / 3; object-fit: contain; }
.book-narration-text { display: grid; gap: .25rem; min-width: 0; overflow-wrap: anywhere; }
.book-narration-text > small, .book-narration-text > span { font-size: .78em; opacity: .8; }
.book-narration-text > small { display: flex; align-items: center; gap: .25rem; }
.book-narration-play { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 50%; background: #285f58; color: white; }
</style>
