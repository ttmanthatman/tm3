<script setup lang="ts">
import { computed, ref } from "vue";
import { Globe2, Monitor, Smartphone, Music2 } from "lucide-vue-next";
import type { AdminTools } from "./useAdminTools";
import ParallaxBackground from "../../components/ParallaxBackground.vue";
import { themeBubbleStyle } from "../themes/presentation";
import BubbleSnowCap from "../themes/BubbleSnowCap.vue";
import { useWinterScene } from "../themes/useWinterScene";
import WinterWallpaperMotion from "../themes/WinterWallpaperMotion.vue";
import ThemeSnowfall from "../themes/ThemeSnowfall.vue";
import { cleanMusicPanelFontSize } from "@shared/musicPlayback";

const props = defineProps<{ tools: AdminTools }>();
const { appearanceSection: section, appearanceDraftIcon, appearanceDraftLoginIcon, loginAppearanceEdit: draft,
  appearancePreviewLoginStyle, composerPromptsText, previewTheme, previewArt, appearanceThemePreviewStyle, appearancePreviewChatStyle, winterTowerSymbolDraft,
  appearancePreviewFlashStyle, draftParallaxKit } = props.tools;
const historyPane = ref<HTMLElement | null>(null);
const { active: winterActive, scene, frameStyle } = useWinterScene(historyPane,
  previewArt, winterTowerSymbolDraft, draft);
const previewWallpaperStyle = computed(() => winterActive.value
  ? { backgroundImage: `url("${scene.value.url}")`, backgroundSize: "cover", backgroundPosition: frameStyle.value.left + " center" }
  : appearancePreviewChatStyle.value);
const mobile = ref(false);
const offset = ref(74);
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
        <div v-else class="mock-chat" :data-chrome="previewArt.chrome ? 'framed' : undefined" :class="{ 'snow-caps': previewTheme.snowCaps }" :style="appearanceThemePreviewStyle">
          <b class="mock-title"><Globe2 :size="15" />主聊天室</b>
          <div ref="historyPane" class="mock-history" :style="previewWallpaperStyle">
            <WinterWallpaperMotion v-if="winterActive" :scene="scene" :frame-style="frameStyle" :lights-enabled="previewTheme.wallpaper !== 'winter' || !!previewTheme.snowfall" />
            <ParallaxBackground v-if="section === 'parallax'" :kit="draftParallaxKit" :offset="offset * draft.parallaxSpeed" preview />
            <ThemeSnowfall :image="previewArt.particles" :seconds="previewArt.fallSeconds" v-if="previewArt.particles && section === 'themes' && previewTheme.snowfall" />
            <template v-if="section === 'chat'">
              <span class="music-sample" :style="{ fontSize: cleanMusicPanelFontSize(draft.musicPanelFontSize) + 'px' }"><Music2 :size="16" />正在播放</span>
              <p class="preview-message other" :style="{ background: draft.prayerBubbleOtherColor }">请为今天的出行代祷。</p>
              <p class="preview-message mine" :style="{ background: draft.prayerBubbleMineColor }">一起祷告。</p>
            </template>
            <p v-else-if="section === 'flash'" class="preview-message mine" :style="appearancePreviewFlashStyle">这是一条闪动消息</p>
            <template v-else>
              <p class="preview-message other" :style="themeBubbleStyle(previewTheme, false)"><BubbleSnowCap :images="previewArt.caps" :placement="previewArt.capStyle" v-if="previewArt.caps && previewTheme.snowCaps" :message-id="17" />今晚一起读书吗？</p>
              <p class="preview-message mine" :style="themeBubbleStyle(previewTheme, true)"><BubbleSnowCap :images="previewArt.caps" :placement="previewArt.capStyle" v-if="previewArt.caps && previewTheme.snowCaps" :message-id="18" />好，待会儿见。</p>
            </template>
          </div>
          <div class="mock-composer">{{ prompt }}</div>
        </div>
      </div>
    </div>
    <label v-if="section === 'parallax' && draftParallaxKit" class="scroll-sample">模拟阅读滚动<input v-model.number="offset" type="range" min="-300" max="300" /></label>
    <small v-if="section === 'themes'">{{ previewTheme.name }}</small>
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
.preview-window.phone { max-width: 202px; border-radius: 14px; }
.launcher { padding: 36px 20px; min-height: 180px; display: grid; align-content: center; justify-items: center; gap: 9px; background: #f6f7f4; }
.launcher img { width: 58px; height: 58px; object-fit: cover; border-radius: 14px; }
.appearance-login-preview { min-height: 245px; }
.phone .appearance-login-preview { min-height: 310px; }
.appearance-login-card i { width: 100%; padding: 4px 8px; border-bottom: 1px solid #ccd4cc; font: 10px/1.5 sans-serif; text-align: left; color: #637065; }
.mock-chat { font-family: var(--skin-font,inherit); background: var(--chat-bg); }
[data-chrome="framed"] .preview-message.mine { background-image: linear-gradient(145deg, var(--pack-mine-start), var(--pack-accent) 58%, var(--pack-mine-end)); }
[data-chrome="framed"] .preview-message.other { color: var(--pack-other-ink); background-image: linear-gradient(145deg, var(--pack-other-start), var(--pack-other-fill) 58%, var(--pack-other-end)); }
[data-chrome="framed"] .mock-composer { background: var(--pack-composer); color: var(--pack-composer-ink); }
.mock-title, .mock-composer { display: flex; align-items: center; gap: 7px; padding: 10px 13px; font-size: 12px; }
.mock-title { background: var(--skin-header,var(--panel)); color: var(--skin-header-text,var(--text)); }
.mock-history { isolation: isolate; position: relative; overflow: hidden; min-height: 165px; display: grid; align-content: center; gap: 12px; padding: 16px 12px; }
.phone .mock-history { min-height: 235px; }
.mock-history > .skin-snowfall { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.mock-history .preview-message, .music-sample { position: relative; margin: 0; }
.music-sample { justify-self: start; display: flex; align-items: center; gap: 5px; padding: 5px 8px; border-radius: 5px; color: var(--text); background: var(--panel); }
.mock-composer { color: var(--muted); background: var(--skin-composer,var(--panel)); }
.live-preview > small { display: block; margin-top: 8px; color: #596b60; }
.scroll-sample { display: grid; gap: 6px; margin-top: 12px; font-size: 13px; }
@media (prefers-reduced-motion: reduce) { .mock-history > .skin-snowfall { display: none; } }
</style>
