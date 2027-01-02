<script setup lang="ts">
import { Check, BookMarked } from "lucide-vue-next";
import AppModal from "../../components/ui/AppModal.vue";
import { commentaries, type Commentary } from "../books/commentary";

defineProps<{ open: boolean; selected: Commentary }>();
defineEmits<{ select: [book: Commentary]; close: [] }>();
</script>

<template>
  <Teleport to="body">
    <AppModal :open="open" title="选择注释书" content-class="commentary-picker" @close="$emit('close')">
      <div class="commentary-options">
        <button
          v-for="book in commentaries" :key="book.id" type="button"
          :aria-pressed="selected.id === book.id" :style="{ '--cover': book.color }"
          @click="$emit('select', book)"
        >
          <span class="commentary-cover"><BookMarked :size="19" aria-hidden="true" /></span>
          <span>{{ book.title }}<small>{{ book.scope }}</small></span>
          <Check v-if="selected.id === book.id" :size="18" aria-hidden="true" />
        </button>
        <p>选定后，点「注释」会直接打开这本书。</p>
      </div>
    </AppModal>
  </Teleport>
</template>

<style scoped>
.commentary-options { grid-row: 3; overflow-y: auto; overscroll-behavior: contain; padding: 12px; display: grid; gap: 8px; }
.commentary-options button { display: grid; grid-template-columns: 32px 1fr 18px; align-items: center; gap: 10px; text-align: left; padding: 10px; font: inherit; font-size: 15px; font-weight: 600; line-height: 1.4; color: #362f27; background: #fff; border: 1px solid #e7e3dc; border-radius: 9px; cursor: pointer; }
.commentary-options button:hover { background: #faf8f4; }
.commentary-options button[aria-pressed="true"] { color: var(--cover); border-color: var(--cover); }
.commentary-cover { display: grid; place-items: center; height: 41px; border-radius: 3px 6px 6px 3px; background: var(--cover); color: white; }
.commentary-options small, .commentary-options p { color: #70675d; font-weight: 400; font-size: 12px; }
.commentary-options small { display: block; margin-top: 3px; }
.commentary-options p { margin: 2px 0; text-align: center; }
</style>
