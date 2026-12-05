<script setup lang="ts">
import { Archive, ArrowUpRight, Bell, BookOpen, ChevronRight, Database, DoorOpen, Headphones, Image, Info, Library, MessagesSquare, Monitor, Pin, RotateCcw, Users } from "lucide-vue-next";
import type { ThemeDTO } from "@shared/types";
import { adminPageMeta, type AdminPage } from "./useAdminTools";

defineProps<{ dataOnly: boolean; demoAvailable?: boolean; theme: ThemeDTO }>();
defineEmits<{ open: [page: AdminPage] }>();

const icons = { users: Users, channels: MessagesSquare, reception: DoorOpen, pin: Pin, books: Library, bibleAudio: Headphones, zoom: Monitor, wechatRelay: Bell, data: Database, release: Info, backups: Archive, messages: BookOpen, resources: Image, demo: RotateCcw };
type Entry = keyof typeof icons;
const groups: { title: string; pages: Entry[] }[] = [
  { title: "成员与会话", pages: ["users", "channels", "reception"] },
  { title: "内容", pages: ["pin", "books", "bibleAudio"] },
  { title: "通知与连接", pages: ["zoom", "wechatRelay"] },
  { title: "系统维护", pages: ["data", "release"] }
];
const dataGroups: typeof groups = [{ title: "", pages: ["backups", "messages", "resources", "demo"] }];
</script>

<template>
  <div class="directory" :class="{ compact: dataOnly }">
    <button v-if="!dataOnly" class="appearance-entry" @click="$emit('open', 'appearance')">
      <span><strong>外观与体验</strong><small>品牌、登录页与聊天室皮肤</small></span>
      <span class="current-theme"><i aria-hidden="true"><i v-for="field in ['accent', 'bubbleMine', 'chatBg'] as const" :key="field" :style="{ background: theme.palette[field] }"></i></i>{{ theme.name }}</span>
      <ArrowUpRight :size="21" />
    </button>
    <section v-for="group in dataOnly ? dataGroups : groups" :key="group.title">
      <h3 v-if="group.title">{{ group.title }}</h3>
      <template v-for="page in group.pages" :key="page">
        <button v-if="page !== 'demo' || demoAvailable" class="directory-row" @click="$emit('open', page)">
          <component :is="icons[page]" :size="19" :stroke-width="1.65" />
          <span><b>{{ adminPageMeta[page].title }}</b><small>{{ adminPageMeta[page].description }}</small></span>
          <ChevronRight :size="15" />
        </button>
      </template>
    </section>
  </div>
</template>

<style scoped>
.directory { max-width: 980px; margin: auto; padding: 24px 36px 32px; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 26px 42px; }
.directory.compact { grid-template-columns: minmax(0,1fr); max-width: 780px; }
.appearance-entry { grid-column: 1/-1; display: flex; align-items: center; gap: 18px; padding: 19px 23px; background: #eaf0e9; color: #214b3c; border-left: 3px solid #537b65; text-align: left; }
.appearance-entry:hover { background: #e0eae1; }
.appearance-entry strong { display: block; font: 650 23px/1.35 "Songti SC","STSong",serif; }
.appearance-entry small { display: block; margin-top: 3px; color: #446458; }
.current-theme { margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: 12px; }
.current-theme > i { display: flex; padding-left: 3px; }
.current-theme i i { width: 16px; height: 16px; margin-left: -3px; border-radius: 50%; border: 1px solid #a2afa5; }
h3 { margin: 0; padding-bottom: 8px; border-bottom: 1px solid #bfcac3; font-size: 13px; color: #456456; }
.directory-row { display: flex; width: 100%; min-height: 56px; padding: 8px 2px; align-items: center; gap: 13px; color: #385547; text-align: left; border-bottom: 1px solid #e3e8e3; }
.directory-row:hover, .directory-row:focus-visible { background: #f2f5f1; }
.directory-row span { min-width: 0; flex: 1; }
.directory-row b, .directory-row small { display: block; }
.directory-row b { color: #21332a; font-size: 15px; }
.directory-row small { margin-top: 2px; font-size: 12px; color: #606e64; }
.directory-row > svg { flex-shrink: 0; }
@media (max-width: 660px) {
  .directory { grid-template-columns: minmax(0,1fr); padding: 16px; gap: 20px; }
  .appearance-entry { padding: 14px 12px; gap: 8px; }
  .appearance-entry strong { font-size: 20px; }
  .current-theme { flex-direction: column; gap: 1px; }
}
</style>
