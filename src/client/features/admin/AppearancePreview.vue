<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { Globe2, Monitor, Smartphone, Music2, Mic, Smile, Plus, HandHeart } from "lucide-vue-next";
import type { AdminTools } from "./useAdminTools";
import ParallaxBackground from "../../components/ParallaxBackground.vue";
import { themeBubbleStyle } from "../themes/presentation";
import BubbleSnowCap from "../themes/BubbleSnowCap.vue";
import { useWinterScene } from "../themes/useWinterScene";
import WinterWallpaperMotion from "../themes/WinterWallpaperMotion.vue";
import ThemeSnowfall from "../themes/ThemeSnowfall.vue";
import { cleanMusicPanelFontSize } from "@shared/musicPlayback";
import { wallpaperFitPresentation } from "@shared/wallpaper";
import { useWallpaperPreviewPan } from "../wallpaper/useWallpaperPreviewPan";

const props = defineProps<{ tools: AdminTools }>();
const { appearanceSection: section, appearanceDraftIcon, appearanceDraftLoginIcon, loginAppearanceEdit: draft,
  appearancePreviewLoginStyle, composerPromptsText, previewTheme, previewArt, appearanceThemePreviewStyle, winterTowerSymbolDraft,
  appearancePreviewFlashStyle, draftParallaxKit, previewBackground, previewWallpaperUrl } = props.tools;
const historyPane = ref<HTMLElement | null>(null);
const painting = ref<HTMLImageElement | null>(null);
const panFrame = ref({ ready: false, width: 0, offset: 0 });
const artwork = computed(() => previewBackground.value.source === "theme" ? previewArt.value : undefined);
const config = computed(() => previewBackground.value.config);
const legacyWallpaper = computed(() => !draft.value.wallpaperSource);
const { active: artActive, scene, settings, frameStyle } = useWinterScene(historyPane,
  artwork, winterTowerSymbolDraft, config, panFrame, legacyWallpaper);
const previewImage = computed(() => artActive.value ? scene.value.url : previewWallpaperUrl.value);
const previewConfig = computed(() => artActive.value ? { ...config.value, ...settings.value } : config.value);
const { frame, measure, scroll, style: panStyle } = useWallpaperPreviewPan(historyPane, painting, previewImage, previewConfig);
watchEffect(() => { panFrame.value = frame.value; });
const moving = computed(() => !!previewImage.value && previewConfig.value.wallpaperFit === "pan");
const previewWallpaperStyle = computed(() => {
  const fit = wallpaperFitPresentation(previewConfig.value.wallpaperFit);
  return {
    "--wallpaper-image": previewImage.value && (!moving.value || !frame.value.ready) ? `url("${previewImage.value}")` : "none",
    "--wallpaper-size": moving.value ? "cover" : fit.size,
    "--wallpaper-repeat": fit.repeat
  };
});
const mobile = ref(window.matchMedia("(max-width: 760px)").matches);
const offset = ref(0);
function scrollPreview(event: Event) {
  scroll(event);
  offset.value = (event.currentTarget as HTMLElement).scrollTop;
}
const sampleMessages = [
  "今晚一起读书吗？",
  "好，八点见！我会带上上次读到的那一段，一起聊聊。",
  "我们从上一章接着读。",
  "我会提早一点到。",
  "到时候见！"
];
const brand = computed(() => draft.value.appTitle.trim() || "Team Chat");
const prompt = computed(() => composerPromptsText.value.split("\n").map(line => line.trim()).find(Boolean) || "输入消息…");
</script>

<template>
  <aside class="live-preview" aria-label="实时预览">
    <header>
      <strong>实时预览</strong>
      <div v-if="section !== 'brand'" class="device-switch" aria-label="预览尺寸" role="group">
        <button type="button" aria-label="桌面预览" title="桌面预览" :aria-pressed="!mobile" @click="mobile = false"><Monitor :size="16" /></button>
        <button type="button" aria-label="手机预览" title="手机预览" :aria-pressed="mobile" @click="mobile = true"><Smartphone :size="16" /></button>
      </div>
    </header>
    <div class="preview-stage">
      <div class="preview-window" :class="{ phone: mobile && section !== 'brand' }">
        <div class="preview-browser-bar"><img :src="appearanceDraftIcon" alt="" /><span>{{ brand }}</span></div>
        <div v-if="section === 'brand'" class="launcher">
          <img :src="appearanceDraftIcon" alt="应用图标" /><b>{{ brand }}</b>
        </div>
        <div v-else-if="section === 'login'" class="appearance-login-preview" :class="`login-position-${draft.loginFormPosition}`" :style="appearancePreviewLoginStyle">
          <div class="appearance-login-card">
            <img v-if="draft.loginShowIcon" :src="appearanceDraftLoginIcon" alt="" />
            <b>{{ draft.loginTitle.trim() || 'Team Chat' }}</b>
            <small v-if="draft.loginShowSubtitle && draft.loginSubtitle">{{ draft.loginSubtitle }}</small>
            <i>用户名</i><i>密码</i><span>登录</span>
            <small>持来访口令进入</small><small v-if="draft.registrationEnabled">没有账号？注册</small>
          </div>
        </div>
        <div v-else class="mock-chat" :data-chrome="previewArt.chrome ? 'framed' : undefined" :style="appearanceThemePreviewStyle">
          <div ref="historyPane" class="mock-history" :class="{ 'snow-caps': previewTheme.snowCaps }" :style="previewWallpaperStyle">
            <img v-if="moving" :key="previewImage" ref="painting" class="wallpaper-pan-background" :class="{ ready: frame.ready }"
              :src="previewImage" :style="panStyle" alt="" @load="measure" />
            <WinterWallpaperMotion v-if="artActive && (!moving || frame.ready)" :scene="scene" :frame-style="frameStyle"
              :lights-enabled="previewTheme.wallpaper !== 'winter' || !!previewTheme.snowfall" />
            <ParallaxBackground v-if="previewBackground.source === 'parallax'" :kit="draftParallaxKit" :offset="offset * draft.parallaxSpeed" preview />
            <ThemeSnowfall v-if="previewArt.particles && section === 'themes' && previewTheme.snowfall" :image="previewArt.particles" :seconds="previewArt.fallSeconds" />
            <div class="chat-head"><Globe2 :size="18" /><b>主聊天室</b></div>
            <div class="messages-scroll" tabindex="0" aria-label="示例消息" @scroll="scrollPreview">
              <template v-if="section === 'chat'">
                <div class="music-sample" :style="{ fontSize: cleanMusicPanelFontSize(draft.musicPanelFontSize) + 'px' }"><Music2 :size="16" />正在播放</div>
                <div v-for="mine in [false, true]" :key="String(mine)" class="message-row" :class="{ mine }">
                  <span class="avatar" aria-hidden="true">{{ mine ? '我' : '安' }}</span>
                  <div class="bubble-wrap">
                    <div class="sender-line">{{ mine ? '我' : '安然' }}</div>
                    <div class="bubble prayer-bubble" :style="{ backgroundColor: mine ? draft.prayerBubbleMineColor : draft.prayerBubbleOtherColor }">
                      <div class="prayer-card">
                        <div class="prayer-card-head"><span><HandHeart :size="15" /></span><strong>代祷</strong></div>
                        <p class="prayer-text">{{ mine ? '也请为我们同行的朋友代祷。' : '请为今天的出行代祷。' }}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
              <div v-else-if="section === 'flash'" class="message-row mine">
                <span class="avatar" aria-hidden="true">我</span>
                <div class="bubble-wrap"><div class="bubble" data-message-effect="flash" :style="appearancePreviewFlashStyle"><div class="message-text">这是一条闪动消息</div></div></div>
              </div>
              <template v-else>
                <div v-for="(message, index) in sampleMessages" :key="message" class="message-row" :class="{ mine: index % 2 }">
                  <span class="avatar" aria-hidden="true">{{ index % 2 ? '我' : '安' }}</span>
                  <div class="bubble-wrap">
                    <div class="sender-line">{{ index % 2 ? '我' : '安然' }}</div>
                    <div class="bubble" :style="themeBubbleStyle(previewTheme, !!(index % 2))">
                      <BubbleSnowCap v-if="previewArt.caps && previewTheme.snowCaps && index < 2"
                        :images="previewArt.caps" :placement="previewArt.capStyle" :message-id="17 + index" />
                      <div class="message-text">{{ message }}</div>
                    </div>
                  </div>
                </div>
              </template>
            </div>
            <div class="composer" aria-hidden="true">
              <Mic :size="18" />
              <textarea :value="prompt" rows="1" readonly tabindex="-1" />
              <Smile :size="18" /><Plus :size="18" />
            </div>
          </div>
        </div>
      </div>
    </div>
    <small v-if="section === 'themes'">{{ previewTheme.name }} · {{ mobile ? '手机' : '桌面' }}</small>
  </aside>
</template>

<style scoped>
.live-preview { position: sticky; top: 16px; min-width: 0; color: #27392e; }
header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 9px; min-height: 32px; }
header strong { font-size: 14px; }
header strong::before { content: ""; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #528464; margin-right: 7px; }
.device-switch { display: flex; gap: 3px; }
.device-switch button { width: 34px; height: 32px; display: grid; place-items: center; color: #627368; border-radius: 5px; }
.device-switch button[aria-pressed="true"] { color: #204e38; background: #e1eae1; }
.preview-stage { display: grid; place-items: center; min-height: 300px; padding: 22px 16px; background-color: #edf0eb; background-image: radial-gradient(#c5cec4 .8px,transparent .8px); background-size: 8px 8px; }
.preview-window { width: 100%; min-width: 0; border-radius: 8px; overflow: hidden; background: white; box-shadow: 0 6px 18px #263d2e20, 0 0 0 1px #263d2e18; overflow-wrap: anywhere; }
.preview-window.phone { max-width: 320px; border-radius: 14px; }
.launcher { padding: 36px 20px; min-height: 180px; display: grid; align-content: center; justify-items: center; gap: 9px; background: #f6f7f4; }
.launcher img { width: 58px; height: 58px; object-fit: cover; border-radius: 14px; }
.appearance-login-preview { min-height: 245px; }
.phone .appearance-login-preview { min-height: 310px; }
.appearance-login-card i { width: 100%; padding: 4px 8px; border-bottom: 1px solid #ccd4cc; font: 10px/1.5 sans-serif; text-align: left; color: #637065; }
.mock-chat {
  --safe-top: 0px;
  --composer-bottom-gap: 8px;
  --keyboard-offset: 0px;
  --wallpaper-label-text: #18212b;
  --wallpaper-label-shadow: 0 1px 3px #fff;
  font-family: var(--skin-font, inherit);
}
.mock-history {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  height: 360px;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background: var(--wallpaper-image) center / var(--wallpaper-size) var(--wallpaper-repeat), var(--chat-bg);
}
.phone .mock-history { height: 440px; }
.mock-history > .skin-snowfall { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.mock-history .messages-scroll { grid-row: 2; padding: 10px; position: relative; z-index: 1; }
.mock-history .message-row { flex: 0 0 auto; }
.mock-history .chat-head { gap: 8px; }
.mock-history .composer { grid-row: 3; grid-template-columns: auto minmax(0,1fr) auto auto; align-items: center; padding-inline: 9px; }
.mock-history .composer textarea { width: 100%; pointer-events: none; }
.mock-history > .wallpaper-pan-background:not(.ready) { visibility: hidden; }
.live-preview > small { display: block; margin-top: 8px; }
.music-sample { align-self: flex-start; display: flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 6px; color: var(--text); background: var(--panel); }
@media (max-width: 760px) {
  .preview-stage { padding: 14px 10px; }
  .phone .mock-history { height: 390px; }
}
@media (prefers-reduced-motion: reduce) { .mock-history > .skin-snowfall { display: none; } }
</style>
