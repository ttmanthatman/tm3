<script setup lang="ts">
import { computed, ref } from "vue";
import { Download, ArrowDown, ArrowUp, Plus, RotateCcw, Save, Trash2, Upload } from "lucide-vue-next";
import { MUSIC_PANEL_FONT_SIZE_MAX, MUSIC_PANEL_FONT_SIZE_MIN, cleanMusicPanelFontSize } from "@shared/musicPlayback";
import type { ThemeDTO } from "@shared/types";
import { parallaxAssetUrl } from "../../parallax";
import ParallaxBackground from "../../components/ParallaxBackground.vue";
import RainbowOrbitControls from "../../components/decorations/RainbowOrbitControls.vue";
import WallpaperDisplayControls from "../wallpaper/WallpaperDisplayControls.vue";
import AppearancePreview from "./AppearancePreview.vue";
import HandwritingFontSettings from "./HandwritingFontSettings.vue";
import { loginBackgroundFitOptions, loginPositionOptions, primaryColorFields } from "./useAppearanceSettings";
import type { AdminTools } from "./useAdminTools";

const props = defineProps<{ tools: AdminTools; themeSwatchStyle: (theme: ThemeDTO) => { background: string } }>();
const {
  appearanceSection, appearancePreviewOpen, appearanceThemeAdvancedOpen, loginAppearanceEdit,
  flashEffectEdit, rainbowOrbitEdit, composerPromptsText, composerPromptIntervalEdit,
  composerPromptAppearEdit, composerPromptDisappearEdit, composerPromptGapEdit, customThemeEdit,
  defaultThemeDraft, previewTheme, previewArt, previewWallpaperUrl, wallpaperSourceDraft, wallpaperDisplayDraft, winterTowerSymbolDraft, parallaxLayerInput, parallaxLayerUploadBusy, appearanceDraftIcon, appearanceDraftLoginIcon,
  appearancePreviewLoginStyle, parallaxKitOptions, draftParallaxKit, parallaxSpeedLabel, appearanceThemeOptions,
  customThemeDraftIds, appearanceAdvancedColorFields, openAppearanceImagePicker, createParallaxKit,
  deleteParallaxKit, restoreBuiltInParallaxKit, moveParallaxLayer, removeParallaxLayer, pickParallaxLayer,
  uploadParallaxLayer, addFlashColor, removeFlashColor, editTheme, resetThemeEditor, saveCustomTheme,
  deleteCustomTheme, themeEditorOpen, appearanceSaveBusy, themePackBusy, transferTheme, bundled
} = props.tools;
const otherSections = [
  { id: "chat", label: "聊天体验" },
  { id: "brand", label: "品牌与标签页" },
  { id: "login", label: "登录页" },
  { id: "flash", label: "消息闪动特效" }
] as const;
const hasTowerTip = computed(() => !!(previewArt.value.landscape?.towerTip || previewArt.value.portrait?.towerTip));
const packInput = ref<HTMLInputElement>();
function importTheme() {
  const file = packInput.value?.files?.[0];
  if (packInput.value) packInput.value.value = "";
  if (file) void transferTheme(file);
}
</script>

<template>
  <div class="studio" :class="{ 'show-preview': appearancePreviewOpen }">
    <fieldset class="studio-editor form-grid" :disabled="appearanceSaveBusy || themePackBusy" aria-label="编辑外观">
      <div v-if="appearanceSection !== 'themes'" class="other-sections" role="group" aria-label="其他体验设置">
        <button v-for="item in otherSections" :key="item.id" type="button" class="mini-btn secondary"
          :aria-pressed="appearanceSection === item.id" @click="appearanceSection = item.id">{{ item.label }}</button>
      </div>
      <template v-if="appearanceSection === 'brand'">
        <label class="inline-field-row">
          <span>浏览器标签页</span>
          <input v-model="loginAppearanceEdit.appTitle" maxlength="80" placeholder="浏览器标签页标题" aria-label="浏览器标签页标题" />
        </label>
        <div class="appearance-image-control">
          <button class="appearance-image-preview-button login-icon-preview" @click="openAppearanceImagePicker('appIconPath', '选择标签页图标', '适合方形或接近方形的小图。')" aria-label="选择标签页图标">
            <img :src="appearanceDraftIcon" alt="" />
          </button>
          <div>
            <strong>标签页图标</strong>
            <small>点击更换，用于标签页、收藏夹和应用入口。</small>
          </div>
        </div>
      </template>

      <template v-else-if="appearanceSection === 'login'">

        <div class="login-brand-grid">
          <label>登录页标题<input v-model="loginAppearanceEdit.loginTitle" maxlength="80" placeholder="登录页标题" aria-label="登录页标题" /></label>
          <label>副标题<input v-model="loginAppearanceEdit.loginSubtitle" maxlength="160" placeholder="登录页副标题" aria-label="登录页副标题" /></label>
        </div>
        <div class="check-grid login-visibility-options">
          <label class="check-row"><input v-model="loginAppearanceEdit.loginShowIcon" type="checkbox" /> 显示登录页图标</label>
          <label class="check-row"><input v-model="loginAppearanceEdit.loginShowSubtitle" type="checkbox" /> 显示登录页副标题</label>
        </div>

        <label>登录区域位置</label>
        <div class="segmented-row login-position-options">
          <button
            v-for="option in loginPositionOptions"
            :key="option.value"
            class="mini-btn"
            :class="{ secondary: loginAppearanceEdit.loginFormPosition !== option.value }"
            :aria-pressed="loginAppearanceEdit.loginFormPosition === option.value"
            @click="loginAppearanceEdit.loginFormPosition = option.value"
          >
            {{ option.label }}
          </button>
        </div>

        <div class="appearance-image-stack">
          <div class="appearance-image-control">
            <button class="appearance-image-preview-button login-icon-preview" @click="openAppearanceImagePicker('loginIconPath', '选择登录页图标', '登录卡片中的品牌图标，建议方形图片。')" aria-label="选择登录页图标">
              <img :src="appearanceDraftLoginIcon" alt="" />
            </button>
            <div>
              <strong>登录页图标</strong>
              <small>{{ loginAppearanceEdit.loginIconPath || "使用默认图标，点击图标更换" }}</small>
            </div>
          </div>
          <div class="appearance-image-control">
            <button class="appearance-image-preview-button login-background-preview" :style="appearancePreviewLoginStyle" @click="openAppearanceImagePicker('loginBackgroundPath', '选择登录页背景', '适合横向或竖向大图，可在这里设置显示方式。', 'loginBackgroundFit')" aria-label="选择登录页背景"></button>
            <div>
              <strong>登录页背景</strong>
              <small>{{ loginAppearanceEdit.loginBackgroundPath || "未设置背景图，点击预览更换" }}</small>
            </div>
            <select v-model="loginAppearanceEdit.loginBackgroundFit" aria-label="登录页背景显示方式">
              <option v-for="option in loginBackgroundFitOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
          </div>
        </div>

        <label class="check-row"><input v-model="loginAppearanceEdit.registrationEnabled" type="checkbox" /> 开放注册</label>
      </template>

      <template v-else-if="appearanceSection === 'chat'">

        <label>圣经滑动切换</label>
        <label class="check-row"><input v-model="loginAppearanceEdit.bibleSwipeEnabled" type="checkbox" role="switch" /> 左右滑动切换聊天室与圣经</label>
        <small>聊天室右滑进入圣经，左滑返回。</small>
        <label class="check-row"><input v-model="loginAppearanceEdit.bibleSwipeProtectInteractions" type="checkbox" role="switch" :disabled="!loginAppearanceEdit.bibleSwipeEnabled" /> 书写、拖动进度时屏蔽滑动切换</label>

        <div class="wallpaper-pan-controls">
          <label>
            <span><b>「歌」小窗字号</b><output>{{ cleanMusicPanelFontSize(loginAppearanceEdit.musicPanelFontSize) }}px</output></span>
            <input v-model.number="loginAppearanceEdit.musicPanelFontSize" type="range" :min="MUSIC_PANEL_FONT_SIZE_MIN" :max="MUSIC_PANEL_FONT_SIZE_MAX" step="1" />
            <small>调整点击「歌」弹出的播放小窗文字大小，对所有成员生效。</small>
          </label>
        </div>
        <label>代祷卡片颜色</label>
        <div class="color-grid">
          <label class="color-row">
            <span>自己的代祷卡片</span>
            <input v-model="loginAppearanceEdit.prayerBubbleMineColor" type="color" />
            <code>{{ loginAppearanceEdit.prayerBubbleMineColor }}</code>
          </label>
          <label class="color-row">
            <span>别人的代祷卡片</span>
            <input v-model="loginAppearanceEdit.prayerBubbleOtherColor" type="color" />
            <code>{{ loginAppearanceEdit.prayerBubbleOtherColor }}</code>
          </label>
        </div>

        <label for="admin-composer-prompts">输入框引导语</label>
        <div class="composer-prompt-settings">
          <textarea id="admin-composer-prompts" v-model="composerPromptsText" rows="4" placeholder="一行一条，例如：分享下今天的恩典？"></textarea>
          <small>输入框空闲时轮播这些引导语，文字逐字显现、逐字熄灭；有人 @ 成员时立即提醒「回应一下」。清空列表可关闭轮播。</small>
          <label class="flash-interval-row">
            <span>显示时长（秒）</span>
            <input v-model.number="composerPromptIntervalEdit" type="number" min="1" max="30" step="0.5" />
          </label>
          <label class="flash-interval-row">
            <span>出现动画（秒）</span>
            <input v-model.number="composerPromptAppearEdit" type="number" min="0.3" max="5" step="0.1" />
          </label>
          <label class="flash-interval-row">
            <span>消失动画（秒）</span>
            <input v-model.number="composerPromptDisappearEdit" type="number" min="0.3" max="5" step="0.1" />
          </label>
          <label class="flash-interval-row">
            <span>间隔时间（秒）</span>
            <input v-model.number="composerPromptGapEdit" type="number" min="1" max="60" step="1" />
          </label>
        </div>
        <details class="extra-controls"><summary>彩虹描边特效</summary><RainbowOrbitControls v-model="rainbowOrbitEdit" /></details>
        <details class="extra-controls"><summary>手写字体 · 上传后立即生效</summary><HandwritingFontSettings /></details>
      </template>

      <template v-else-if="appearanceSection === 'themes'">
        <section v-if="!themeEditorOpen" class="studio-section">
          <h3>全站默认</h3>
          <p>个人可分别选择皮肤和壁纸，跟随全站的成员会在保存后更新。</p>
          <label>皮肤
            <select v-model="defaultThemeDraft" aria-label="全站默认皮肤">
              <option v-for="theme in appearanceThemeOptions" :key="theme.id" :value="theme.id">{{ theme.name }}</option>
            </select>
          </label>
          <label>壁纸来源
            <select v-model="wallpaperSourceDraft">
              <option value="theme">皮肤配套壁纸</option>
              <option value="image">图库壁纸</option>
              <option value="parallax">卷轴背景</option>
              <option value="off">只用皮肤底色</option>
            </select>
          </label>
          <template v-if="wallpaperSourceDraft === 'theme'">
            <small v-if="!previewArt.landscape">当前皮肤使用纯色背景。</small>
            <WallpaperDisplayControls v-else v-model="wallpaperDisplayDraft" artwork />
            <label v-if="hasTowerTip">{{ previewTheme.wallpaper === "winter" ? "冬夜公园 · 塔顶灯饰" : "塔顶灯饰" }}
              <select v-model="winterTowerSymbolDraft">
                <option value="cross">红灯十字架</option>
                <option value="star">红灯五角星</option>
              </select>
            </label>
          </template>
          <template v-else-if="wallpaperSourceDraft === 'image'">
            <div class="default-wallpaper-picker">
              <img v-if="previewWallpaperUrl" :src="previewWallpaperUrl" alt="全站壁纸草稿" />
              <button type="button" class="mini-btn secondary" @click="openAppearanceImagePicker('wallpaperPath', '选择全站壁纸', '可从已有图片选择，也可上传新图。保存外观后对跟随全站壁纸的成员生效。')">
                {{ previewWallpaperUrl ? "更换全站壁纸" : "选择全站壁纸" }}
              </button>
            </div>
            <WallpaperDisplayControls v-if="previewWallpaperUrl" v-model="wallpaperDisplayDraft" />
          </template>
        </section>
        <template v-if="!themeEditorOpen && wallpaperSourceDraft === 'parallax'">
          <div class="parallax-section-heading">
            <div><b>卷轴套件</b><small>选择现有套件，或创建套件后逐层上传透明 PNG。</small></div>
            <button type="button" class="mini-btn secondary" @click="createParallaxKit"><Plus :size="14" />新建套件</button>
          </div>
          <div class="parallax-kit-grid">
            <button
              v-for="kit in parallaxKitOptions"
              :key="kit.id"
              type="button"
              class="parallax-kit-card"
              :class="{ selected: loginAppearanceEdit.parallaxKit === kit.id }"
              @click="loginAppearanceEdit.parallaxKit = kit.id"
            >
              <span class="parallax-kit-thumbnail"><ParallaxBackground :kit="kit" :offset="34" preview /></span>
              <strong>{{ kit.name }}</strong>
              <small>{{ kit.description }}</small>
            </button>
          </div>
          <section v-if="draftParallaxKit" class="parallax-kit-editor">
            <header>
              <div>
                <b>套件设置</b>
                <small>{{ draftParallaxKit.layers.length }} 层 · 下方顺序为从后到前</small>
              </div>
              <button v-if="draftParallaxKit.builtIn" type="button" class="mini-btn secondary" @click="restoreBuiltInParallaxKit"><RotateCcw :size="14" />恢复官方设置</button>
              <button v-else type="button" class="mini-btn danger-action" @click="deleteParallaxKit(draftParallaxKit)"><Trash2 :size="14" />删除套件</button>
            </header>
            <div class="parallax-kit-fields">
              <label><span>套件名称</span><input v-model="draftParallaxKit.name" maxlength="40" /></label>
              <label><span>说明</span><input v-model="draftParallaxKit.description" maxlength="120" /></label>
              <label><span>素材署名</span><input v-model="draftParallaxKit.credit" maxlength="120" placeholder="可选" /></label>
            </div>
            <div class="parallax-layer-toolbar">
              <div><b>图层</b><small>速度 0 为固定；上下位置单位为像素；画布高度 1.00× 通常适合等尺寸图层。</small></div>
              <button type="button" class="mini-btn secondary" :disabled="parallaxLayerUploadBusy" @click="pickParallaxLayer"><Upload :size="14" />{{ parallaxLayerUploadBusy ? "上传中…" : "上传图层" }}</button>
              <input ref="parallaxLayerInput" class="hidden" type="file" accept="image/*" @change="uploadParallaxLayer" />
            </div>
            <div v-if="draftParallaxKit.layers.length" class="parallax-layer-list">
              <article v-for="(layer, index) in draftParallaxKit.layers" :key="layer.id" class="parallax-layer-row" :data-layer-id="layer.id">
                <div class="parallax-layer-thumb" :style="{ backgroundImage: `url(${parallaxAssetUrl(draftParallaxKit.id, layer.file)})` }"></div>
                <div class="parallax-layer-main">
                  <label><span>{{ index + 1 }} · {{ index === 0 ? "最远" : index === draftParallaxKit.layers.length - 1 ? "最前" : "中间" }}</span><input v-model="layer.name" maxlength="40" /></label>
                  <div class="parallax-layer-values">
                    <label><span>速度比</span><input v-model.number="layer.speed" type="number" min="0" max="3" step="0.01" /></label>
                    <label><span>上下位置</span><input v-model.number="layer.yOffset" type="number" min="-600" max="600" step="1" /><em>px</em></label>
                    <label><span>画布高度</span><input v-model.number="layer.heightScale" type="number" min="0.25" max="4" step="0.05" /><em>×</em></label>
                  </div>
                </div>
                <div class="parallax-layer-actions">
                  <button type="button" class="icon-btn" :disabled="index === 0" title="向后移动" @click="moveParallaxLayer(index, -1)"><ArrowUp :size="15" /></button>
                  <button type="button" class="icon-btn" :disabled="index === draftParallaxKit.layers.length - 1" title="向前移动" @click="moveParallaxLayer(index, 1)"><ArrowDown :size="15" /></button>
                  <button type="button" class="icon-btn danger-action" title="移除图层" @click="removeParallaxLayer(index)"><Trash2 :size="15" /></button>
                </div>
              </article>
            </div>
            <p v-else class="parallax-empty-layers">还没有图层。上传的第一张图会作为最远背景，后续图层依次放在它前面。</p>
          </section>
          <label class="parallax-speed-field">
            <span><b>相对移动速度</b><output>{{ parallaxSpeedLabel }}</output></span>
            <input v-model.number="loginAppearanceEdit.parallaxSpeed" type="range" min="0.25" max="3" step="0.05" :disabled="loginAppearanceEdit.parallaxKit === 'none'" />
            <small>1.00× 为推荐速度；向上查看历史时景色向左，向下阅读及新消息跟随时向右。</small>
          </label>
          <p v-if="draftParallaxKit?.credit" class="parallax-credit">素材：{{ draftParallaxKit.credit }}</p>
        </template>
        <template v-if="themeEditorOpen">
          <div class="theme-editor-head">
            <input v-model="customThemeEdit.name" maxlength="24" placeholder="主题名称" aria-label="主题名称" />
            <button class="mini-btn secondary" @click="themeEditorOpen = false">取消编辑</button>
          </div>
          <div class="skin-options">
            <label>字体<select v-model="customThemeEdit.font"><option value="system">沿用界面字体</option><option value="sans">黑体</option><option value="song">宋体</option><option value="kai">楷体</option></select></label>
            <label>配套墙纸
              <select v-model="customThemeEdit.wallpaper">
                <option v-if="customThemeEdit.resources?.landscape && !bundled.some(theme => theme.pack === customThemeEdit.pack)" value="package">主题包墙纸</option>
                <option value="shared">无配套壁纸</option>
                <option v-for="art in bundled.filter(theme => theme.resources?.landscape)" :key="art.id" :value="art.wallpaper">{{ art.name.split(" · ").at(-1) }}</option>
              </select>
            </label>
            <label><input v-model="customThemeEdit.snowCaps" type="checkbox" /> 气泡积雪</label>
            <label><input v-model="customThemeEdit.snowfall" type="checkbox" /> 聊天室飘雪</label>
          </div>
          <div class="color-grid">
            <label v-for="field in primaryColorFields" :key="field.key" class="color-row">
              <span>{{ field.label }}</span>
              <input v-model="customThemeEdit.palette[field.key]" type="color" />
              <code>{{ customThemeEdit.palette[field.key] }}</code>
            </label>
          </div>
          <button class="mini-btn secondary" @click="appearanceThemeAdvancedOpen = !appearanceThemeAdvancedOpen">{{ appearanceThemeAdvancedOpen ? "收起更多颜色" : "更多颜色" }}</button>
          <div v-if="appearanceThemeAdvancedOpen" class="color-grid">
            <label v-for="field in appearanceAdvancedColorFields" :key="field.key" class="color-row">
              <span>{{ field.label }}</span>
              <input v-model="customThemeEdit.palette[field.key]" type="color" />
              <code>{{ customThemeEdit.palette[field.key] }}</code>
            </label>
          </div>
          <button class="mini-btn secondary" @click="saveCustomTheme"><Save :size="15" />完成编辑</button>

        </template>
        <div v-if="!themeEditorOpen" class="library-heading">
          <b>皮肤库</b>
          <input ref="packInput" type="file" accept=".zip,application/zip" hidden aria-label="选择主题包" @change="importTheme" />
          <button class="mini-btn secondary" @click="packInput?.click()"><Upload :size="14" />{{ themePackBusy ? "处理中…" : "上传主题包" }}</button>
          <button class="mini-btn secondary" @click="resetThemeEditor"><Plus :size="14" />新建皮肤</button>
        </div>
        <small v-if="!themeEditorOpen">可导出任一主题作为模板。上传的 ZIP 需包含 theme.json 和配套图片，最大 16 MB。</small>
        <div v-if="!themeEditorOpen" class="theme-admin-list">
          <article v-for="theme in appearanceThemeOptions" :key="theme.id" class="theme-admin-row">
            <span class="theme-admin-swatch" :style="themeSwatchStyle(theme)"></span>
            <div class="theme-name"><b>{{ theme.name }}</b><small>{{ customThemeDraftIds.has(theme.id) ? "自定义" : "内置" }}</small></div>
            <button class="mini-btn secondary" :aria-label="'导出主题包 ' + theme.name" title="导出主题包" @click="transferTheme(theme)"><Download :size="15" /></button>
            <button class="mini-btn secondary" @click="editTheme(theme)">编辑</button>
            <button v-if="customThemeDraftIds.has(theme.id)" class="mini-btn danger-action" @click="deleteCustomTheme(theme)"><Trash2 :size="14" />删除</button>
          </article>
        </div>
      </template>

      <template v-else>

        <div class="flash-effect-editor">
          <label class="flash-interval-row">
            <span>闪动间隔（秒）</span>
            <input v-model.number="flashEffectEdit.intervalSeconds" type="number" min="0.01" max="10" step="0.01" />
          </label>
          <label class="flash-interval-row">
            <span>色彩过渡</span>
            <select v-model="flashEffectEdit.transitionMode">
              <option value="smooth">渐变过渡</option>
              <option value="step">硬切换</option>
            </select>
          </label>
          <div class="color-grid">
            <label v-for="(color, index) in flashEffectEdit.colors" :key="index" class="color-row flash-color-row">
              <span>第 {{ index + 1 }} 色</span>
              <input v-model="flashEffectEdit.colors[index]" type="color" />
              <button class="mini-btn secondary" :disabled="flashEffectEdit.colors.length <= 1" @click.prevent="removeFlashColor(index)">删除</button>
            </label>
          </div>
          <div class="action-grid">
            <button class="mini-btn secondary" :disabled="flashEffectEdit.colors.length >= 10" @click="addFlashColor">增加颜色</button>
          </div>
        </div>
      </template>
    </fieldset>
    <AppearancePreview :tools="tools" />
  </div>
</template>

<style scoped>
.studio { display: grid; align-items: start; grid-template-columns: minmax(0,1.06fr) minmax(0,.94fr); gap: clamp(24px,4vw,48px); width: min(100%,1060px); margin: 0 auto; padding: 22px 32px 32px; }
.studio-editor { margin: 0; padding: 0; border: 0; min-width: 0; align-content: start; gap: 11px; }
.studio-editor > label:not(:first-child):not(.check-row), .extra-controls { margin-top: 7px; }
.studio-editor > small { color: var(--muted); font-size: 12px; }
.studio-editor .appearance-image-control, .studio-editor .parallax-kit-editor { border: 0; border-top: 1px solid var(--line); border-radius: 0; padding: 12px 0; background: transparent; }
.studio-editor .color-row, .studio-editor .theme-admin-row { border: 0; border-bottom: 1px solid var(--line); border-radius: 0; padding-inline: 0; background: transparent; }
.studio-editor .parallax-kit-grid { grid-template-columns: repeat(auto-fit,minmax(min(140px,100%),1fr)); }
.theme-name { display: grid; gap: 2px; overflow-wrap: anywhere; }
.library-heading [hidden] { display: none; }
.library-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
.studio-section { display: grid; gap: 11px; padding: 16px; border: 1px solid var(--line); border-radius: 10px; }
.studio-section h3, .studio-section p { margin: 0; }
.studio-section h3 { font-size: 17px; }
.studio-section p, .studio-section small { font-size: 13px; color: var(--muted); }
.studio-section label { display: grid; gap: 5px; }
.default-wallpaper-picker, .other-sections { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.default-wallpaper-picker img { width: 88px; height: 58px; object-fit: cover; border-radius: 6px; }
.other-sections button[aria-pressed="true"] { box-shadow: inset 0 -2px var(--accent); }
.extra-controls { border-top: 1px solid var(--line); padding-top: 12px; }
.extra-controls summary { cursor: pointer; font-weight: 600; font-size: 14px; }
@media (max-width: 760px) {
  .studio { display: block; padding: 14px 16px 24px; }
  .studio:not(.show-preview) > .live-preview, .studio.show-preview > .studio-editor { display: none; }
}
</style>
