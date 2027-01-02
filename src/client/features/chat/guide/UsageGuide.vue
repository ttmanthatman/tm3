<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  BookOpen, Check, ChevronLeft, ChevronRight, CirclePlay, FileText, HeartHandshake,
  Library, MessageCircle, Monitor, Music, PenLine, Search, Sparkles, Users, X, ZoomIn, ZoomOut
} from "lucide-vue-next";
import { chapters, findSteps, groups, type Chapter } from "./guide";

import GuideDemo from "./GuideDemo.vue";
import { guideLink, type GuideLink } from "./links";

const props = defineProps<{ link?: GuideLink }>();
const figures = import.meta.glob<string>("./figures/*.webp", { eager: true, query: "?url", import: "default" });
const icons = [MessageCircle, PenLine, HeartHandshake, BookOpen, Library, Music, Users, Sparkles, Monitor];
const query = ref("");
const category = ref<number | null>(null);
const current = ref<Chapter>();
const stepIndex = ref(0);
const enlarged = ref("");
const videoMode = ref(false);
const player = ref<InstanceType<typeof GuideDemo>>();
const list = ref<HTMLElement>();
const reader = ref<HTMLElement>();
const search = ref<HTMLInputElement>();
const back = ref<HTMLButtonElement>();
const matches = computed(() => findSteps(query.value));
const subset = computed(() => {
  const group = category.value === null ? null : groups[category.value];
  return group ? chapters.slice(group.start - 1, group.end) : chapters;
});
let trigger: HTMLElement | null = null;

function choose(index: number | null, event: MouseEvent) {
  if (index !== null && groups[index].start === groups[index].end) {
    void open(chapters[groups[index].start - 1], 0, event);
    return;
  }
  category.value = index === category.value ? null : index;
  list.value?.scrollTo(0, 0);
}
function stamp(t: number) {
  return [Math.floor(t / 60), Math.floor(t % 60)].map(n => String(n).padStart(2, "0")).join(":");
}
let positionedAt = 0;
function scrollStep(i: number) {
  const root = reader.value;
  const item = root?.querySelector<HTMLElement>('[data-step="' + i + '"]');
  if (!root || !item) return;
  root.scrollTop = i === 0 ? 0 : root.scrollTop + item.getBoundingClientRect().top - root.getBoundingClientRect().top - 10;
  positionedAt = root.scrollTop;
}
function play(i: number) {
  stepIndex.value = i;
  player.value?.seek(i);
}

function follow(index: number) {
  stepIndex.value = index;
  const button = reader.value?.querySelector<HTMLElement>('[data-step="' + index + '"]');
  if (button && reader.value) {
    const row = button.getBoundingClientRect();
    const panel = reader.value.getBoundingClientRect();
    if (row.bottom > panel.bottom || row.top < panel.top) scrollStep(index);
  }
}

watch(() => props.link, async link => {
  if (!link) return;
  videoMode.value = link.video;
  current.value = chapters.find(c => c.id === link.chapter);
  const i = link.step ?? 0;
  stepIndex.value = current.value?.steps[i] ? i : 0;
  await nextTick();
  scrollStep(stepIndex.value);
  player.value?.seek(stepIndex.value, false);
}, { immediate: true });

async function open(chapter: Chapter, i: number, event: MouseEvent) {
  if (!current.value) trigger = event.currentTarget as HTMLElement;
  player.value?.pause();
  current.value = chapter;
  stepIndex.value = i;
  enlarged.value = "";
  await nextTick();
  back.value?.focus({ preventScroll: true });
  scrollStep(i);
  if (videoMode.value) play(i);
}
function closeChapter() {
  player.value?.pause();
  current.value = undefined;
  nextTick(() => trigger?.focus({ preventScroll: true }));
}
function followReading() {
  const root = reader.value;
  // Near the end of a chapter the browser cannot align the requested step to the top.
  if (!root || videoMode.value || root.scrollTop === positionedAt) return;
  positionedAt = root.scrollTop;
  const top = root.getBoundingClientRect().top;
  const step = Array.from(root.querySelectorAll<HTMLElement>("[data-step]"))
    .find(el => el.getBoundingClientRect().bottom > top + 32);
  if (step) stepIndex.value = Number(step.dataset.step);
}

async function switchMode(video: boolean) {
  if (videoMode.value === video) return;
  player.value?.pause();
  videoMode.value = video;
  await nextTick();
  if (current.value) {
    scrollStep(stepIndex.value);
    if (video) play(stepIndex.value);
  }
}
function clearSearch() {
  query.value = "";
  search.value?.focus();
}
defineExpose({ pause: () => player.value?.pause() });
</script>

<template>
  <section class="help-reader" data-no-bible-swipe aria-label="操作指南">
    <div class="guide-top">
      <button v-if="current" ref="back" class="back" type="button" @click="closeChapter">
        <ChevronLeft :size="19" />{{ query.trim() ? "搜索结果" : "目录" }}
      </button>
      <strong v-else>操作指南</strong>
      <div class="modes" role="group" aria-label="查看方式">
        <a :href="guideLink(false, current?.id, stepIndex)" :aria-current="!videoMode ? 'page' : undefined" @click.exact.prevent="switchMode(false)"><FileText :size="16" />图文版</a>
        <a :href="guideLink(true, current?.id, stepIndex)" :aria-current="videoMode ? 'page' : undefined" @click.exact.prevent="switchMode(true)"><CirclePlay :size="17" />视频版</a>
      </div>
    </div>
    <div v-show="!current" class="catalog">
      <div class="search-bar">
        <Search :size="19" />
        <input ref="search" v-model="query" type="search" aria-label="搜索使用说明" placeholder="搜功能，如手写、连播、接龙" enterkeyhint="search" @keydown.enter="search?.blur()" @input="list?.scrollTo(0, 0)" />
        <button v-if="query" type="button" aria-label="清除搜索" @click="clearSearch"><X :size="18" /></button>
      </div>
      <div ref="list" class="scroll-area">
        <template v-if="!query.trim()">
          <div class="groups" role="group" aria-label="按主题筛选">
            <button v-for="(group, i) in groups" :key="group.label" type="button" :aria-pressed="category === i" @click="choose(i, $event)">
              <span><component :is="icons[i]" :size="22" :stroke-width="1.8" /></span>{{ group.label }}
            </button>
          </div>
          <div class="list-title">
            <strong>{{ category === null ? "全部章节" : groups[category].label }}</strong>
            <button v-if="category !== null" type="button" @click="choose(null, $event)">全部章节</button>
            <small v-else>{{ videoMode ? "语音同步演示" : chapters.length + " 节" }}</small>
          </div>
          <div class="rows">
            <button v-for="c in subset" :key="c.id" type="button" class="row" @click="open(c, 0, $event)">
              <span class="index">{{ c.id }}</span>
              <span><b>{{ c.title }}</b><small>{{ c.intro }}</small></span>
              <CirclePlay v-if="videoMode" :size="20" /><ChevronRight v-else :size="16" />
            </button>
          </div>
        </template>
        <template v-else>
          <div class="list-title" role="status"><strong>{{ matches.length ? '找到 ' + matches.length + ' 处讲解' : '没有找到相关说明' }}</strong></div>
          <p v-if="!matches.length">试试更短的词，比如「笔记」「找书」或「通知」。</p>
          <div class="rows">
            <button v-for="m in matches" :key="m.chapter.id + '-' + m.index" type="button" class="row" @click="open(m.chapter, m.index, $event)">
              <span class="index">{{ m.chapter.id }}</span>
              <span><b>{{ m.step.name }}</b><small>{{ m.chapter.title }}</small></span>
              <CirclePlay v-if="videoMode" :size="20" /><ChevronRight v-else :size="16" />
            </button>
          </div>
        </template>
      </div>
    </div>
    <div v-if="current" :key="current.id" class="chapter" :class="{ watching: videoMode, landscape: current.id === '25' }">
      <GuideDemo v-if="videoMode" ref="player" class="screen" :chapter="current" :index="stepIndex" :figures="figures" @step="follow" @read="switchMode(false)" />
      <div ref="reader" class="scroll-area" @scroll="followReading">
        <article>
          <h2><span>{{ current.id }}</span>{{ current.title }}</h2>
          <template v-for="(step, i) in current.steps" :key="step.name">
            <button v-if="videoMode" :data-step="i" class="cue" type="button" :aria-current="i === stepIndex ? 'step' : undefined" @click="play(i)">
              <span>{{ stamp(step.at) }}</span>{{ step.name }}<Check v-if="i === stepIndex" :size="16" />
            </button>
            <section v-else :data-step="i">
              <h3>{{ step.name }}</h3>
              <p>{{ step.text }}</p>
              <figure v-for="picture in step.pictures" :key="picture.id">
                <div class="figure-scroll">
                  <button class="shot" type="button" :aria-expanded="enlarged === picture.id" :aria-label="(enlarged === picture.id ? '缩小' : '放大') + picture.caption" @click="enlarged = enlarged === picture.id ? '' : picture.id">
                    <img :src="figures['./figures/' + picture.id + '.webp']" :alt="picture.caption" width="780" :height="picture.height" loading="lazy" />
                  </button>
                </div>
                <figcaption><component :is="enlarged === picture.id ? ZoomOut : ZoomIn" :size="15" />{{ enlarged === picture.id ? "滑动查看，再点图片缩小" : picture.caption }}</figcaption>
              </figure>
            </section>
          </template>
          <footer>
            <button v-if="Number(current.id) > 1" type="button" @click="open(chapters[Number(current.id) - 2], 0, $event)"><ChevronLeft :size="16" />上一节</button>
            <button v-if="Number(current.id) < chapters.length" type="button" @click="open(chapters[Number(current.id)], 0, $event)">下一节<ChevronRight :size="16" /></button>
            <button v-else type="button" @click="closeChapter">返回目录</button>
          </footer>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.help-reader {
  --paper: #fcfbf7;
  --ink: #193833;
  --muted: #596c67;
  --pine: #146051;
  --edge: #e3e7df;
  color: var(--ink);
  background: var(--paper);
  font: 16px/1.55 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  container-type: inline-size;
}
.help-reader, .catalog, .chapter { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; flex: 1; }
.help-reader * { box-sizing: border-box; }
button, input, .modes a { font: inherit; color: inherit; border: 0; background: none; padding: 0; margin: 0; }
button, .modes a { text-decoration: none; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 44px; touch-action: manipulation; }
button:focus-visible, a:focus-visible { outline: 2px solid var(--pine); outline-offset: -2px; }
button:active { background: #e9f0e9; }
svg { flex: none; }
small { font-size: 13px; color: var(--muted); }
.guide-top, .list-title, footer { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.guide-top { min-height: 54px; padding: 5px 16px; flex: none; }
.guide-top strong { font-size: 19px; }
.back { color: var(--pine); font-weight: 600; gap: 0; }
.modes { display: flex; background: #e8ede6; border-radius: 12px; padding: 3px; }
.modes a { color: #425d55; min-height: 38px; font-size: 14px; padding: 0 10px; border-radius: 9px; }
.modes a[aria-current] { background: var(--pine); color: white; }
.search-bar { display: flex; align-items: center; flex: none; margin: 4px 15px 10px; border: 1px solid #d6ddd4; border-radius: 13px; color: #687d77; padding: 0 11px; gap: 8px; background: white; }
.search-bar:focus-within { border-color: var(--pine); box-shadow: 0 0 0 2px #14605116; }
input { min-width: 0; flex: 1; min-height: 44px; outline: none; color: var(--ink); }
input::-webkit-search-cancel-button { display: none; }
.search-bar button { width: 44px; margin-right: -10px; }
.scroll-area { flex: 1; overflow: auto; min-height: 0; padding: 0 15px 18px; overscroll-behavior: contain; scrollbar-width: thin; }
.groups { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 5px; padding: 3px 0 8px; }
.groups button { font-size: 14px; padding: 6px 0; flex-direction: column; border-radius: 13px; }
.groups span { display: grid; place-items: center; width: 42px; height: 42px; color: #186758; background: #e1f1e9; border-radius: 15px; }
.groups button:nth-child(3n + 2) span { color: #985520; background: #faebd9; }
.groups button:nth-child(3n) span { color: #88526d; background: #f5e5ea; }
.groups button:nth-child(4n) span { color: #426188; background: #e4ecfa; }
.groups button:last-child { grid-column: 1 / -1; flex-direction: row; background: #e4f1eb; color: var(--pine); gap: 8px; }
.groups button:last-child span { background: transparent; color: inherit; height: 30px; width: 30px; }
.groups button[aria-pressed=true] { background: var(--pine); color: white; }
.groups button[aria-pressed=true] span { color: white; background: transparent; }
.list-title { min-height: 44px; }
.list-title button, footer button { color: var(--pine); font-size: 14px; }
.rows { display: grid; column-gap: 24px; }
.row { width: 100%; text-align: left; padding: 13px 0; gap: 12px; border-top: 1px solid var(--edge); }
.row span:nth-child(2) { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.row b { display: block; font-size: 16px; font-weight: 600; }
.row small { display: block; margin-top: 2px; }
.row svg { color: #6a7c77; }
.index, h2 span { font: 600 15px/1.5 ui-monospace, monospace; color: #98643b; }
.chapter { border-top: 1px solid var(--edge); }
article { margin: auto; max-width: 620px; }
h2 { margin: 18px 0; font-size: 23px; line-height: 1.4; }
h2 span { display: block; font-size: 14px; margin-bottom: 4px; }
article section { padding: 18px 0 20px; border-top: 1px solid var(--edge); }
h3 { font-size: 18px; color: var(--pine); margin: 0 0 7px; }
p { margin: 0; font-size: 17px; line-height: 1.85; overflow-wrap: anywhere; }
figure { margin: 14px auto 0; max-width: 490px; }
.figure-scroll { overflow: auto; border-radius: 12px; border: 1px solid #203a3220; }
.shot { display: block; width: 100%; cursor: zoom-in; }
.shot[aria-expanded=true] { width: min(190%,780px); cursor: zoom-out; }
.shot img { display: block; width: 100%; height: auto; }
figcaption { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; color: var(--muted); margin: 8px 0 0; }
footer { border-top: 1px solid var(--edge); padding-top: 8px; }
footer button:last-child { margin-left: auto; }
.screen { height: 62%; flex: none; }
.landscape figure { max-width: 100%; }
.landscape .shot[aria-expanded=true] { width: min(290%,1152px); }
.landscape .screen { height: min(64%, calc(56.25vw + 112px)); }
.watching h2 { font-size: 17px; margin: 12px 0 8px; }
.watching h2 span { display: inline; margin-right: 8px; }
.cue { width: 100%; text-align: left; padding: 10px 8px; gap: 10px; justify-content: start; font-size: 15px; border-radius: 8px; }
.cue span { font: 13px ui-monospace,monospace; }
.cue[aria-current] { color: white; background: var(--pine); }
.cue svg { margin-left: auto; }
@container (min-width: 680px) {
  .groups { grid-template-columns: repeat(8,minmax(0,1fr)); }
  .rows { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .scroll-area { padding-inline: 26px; }
  .guide-top { padding-inline: 26px; }
  .search-bar { margin-inline: 26px; }
  .watching { flex-direction: row; }
  .screen { width: 46%; height: 100%; }
  .landscape .screen { width: 63%; height: 100%; }
}
@container (max-width: 335px) {
  .groups button { font-size: 13px; }
  .scroll-area { padding-inline: 10px; }
  .modes a { padding-inline: 8px; }
}
@media (hover:hover) {
  .row:hover, .groups button:hover:not([aria-pressed=true]), .cue:hover:not([aria-current]) { background: #edf3ed; }
}
</style>
