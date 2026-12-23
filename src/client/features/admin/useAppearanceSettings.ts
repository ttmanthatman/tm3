import { resolveResources } from "../themes/winterScenes";
import { themeProperties } from "../themes/presentation";
import { builtInThemes, defaultPalette, surfaceDefaults } from "@shared/themes";
import { resolveChatBackground, type WallpaperConfig, type WallpaperSource } from "@shared/wallpaper";
import { cleanRainbowOrbit } from "@shared/rainbowOrbit";
import { computed, ref, type Ref } from "vue";
import type {
  AdminAttachmentDTO,
  AppearanceDTO,
  FlashEffectSettingsDTO,
  ParallaxKitDTO,
  ParallaxLayerDTO,
  ThemeDTO,
  ThemePaletteDTO
} from "@shared/types";
import { api, authHeaders } from "../../api";
import { randomId } from "../../randomId";
import { useChatStore } from "../../store";
import { DEFAULT_PARALLAX_KITS, cleanParallaxKits, cleanParallaxSpeed, parallaxKit } from "../../parallax";
import {
  cleanWallpaperPanDirection,
  cleanWallpaperPanFocusX,
  cleanWallpaperPanSpeed,
  type WallpaperPanDirection
} from "@shared/wallpaperPan";
import { cleanMusicPanelFontSize } from "@shared/musicPlayback";
import {
  DEFAULT_COMPOSER_PROMPT_APPEAR,
  DEFAULT_COMPOSER_PROMPT_DISAPPEAR,
  DEFAULT_COMPOSER_PROMPT_GAP,
  DEFAULT_COMPOSER_PROMPT_INTERVAL,
  cleanComposerPromptAppearSeconds,
  cleanComposerPromptDisappearSeconds,
  cleanComposerPromptGapSeconds,
  cleanComposerPromptIntervalSeconds,
  cleanComposerPrompts
} from "@shared/composerPrompts";
import { exportThemeArchive, uploadThemeArchive } from "./themeArchive";
import { themeSlug } from "./adminFormat";

export type WallpaperFit = AppearanceDTO["wallpaperFit"];
export type LoginBackgroundFit = AppearanceDTO["loginBackgroundFit"];
export type LoginFormPosition = AppearanceDTO["loginFormPosition"];
export type AppearanceSection = "brand" | "login" | "chat" | "themes" | "flash";
export type AppearanceImageField = "appIconPath" | "loginIconPath" | "loginBackgroundPath" | "wallpaperPath";
export type AppearanceFitField = "loginBackgroundFit" | "wallpaperFit";

function editorPalette(palette: ThemePaletteDTO): ThemePaletteDTO {
  const draft = { ...palette };
  for (const key of Object.keys(surfaceDefaults) as Array<keyof typeof surfaceDefaults>) {
    draft[key] ??= palette[surfaceDefaults[key]];
  }
  return draft;
}

export const colorFields: Array<{ key: keyof ThemePaletteDTO; label: string }> = [
  { key: "accent", label: "按钮颜色" },
  { key: "accentDark", label: "按钮按下" },
  { key: "buttonText", label: "按钮文字" },
  { key: "bubbleMine", label: "我的气泡背景" },
  { key: "bubbleMineText", label: "我的气泡文字" },
  { key: "bubbleOther", label: "对方气泡背景" },
  { key: "bubbleOtherText", label: "对方气泡文字" },
  { key: "bg", label: "页面背景" },
  { key: "chatBg", label: "聊天区背景" },
  { key: "panel", label: "面板背景" },
  { key: "text", label: "主文字" },
  { key: "muted", label: "辅助文字" },
  { key: "line", label: "边框线" },
  { key: "header", label: "顶栏背景" },
  { key: "headerText", label: "顶栏文字" },
  { key: "composer", label: "输入栏背景" },
  { key: "input", label: "输入框背景" },
  { key: "channels", label: "频道列表" },
  { key: "menu", label: "菜单背景" },
  { key: "pinned", label: "置顶消息背景" },
  { key: "pinnedText", label: "置顶消息文字" },
  { key: "ticker", label: "滚动提示背景" },
  { key: "tickerText", label: "滚动提示文字" },
  { key: "bible", label: "圣经底色" },
  { key: "bibleText", label: "经文颜色" },
  { key: "bookshelf", label: "书架底色" },
  { key: "bookshelfText", label: "书架文字" }
];
export const primaryColorFieldKeys = new Set<keyof ThemePaletteDTO>(["accent", "bubbleMine", "bubbleOther", "chatBg", "text"]);
export const primaryColorFields = colorFields.filter((field) => primaryColorFieldKeys.has(field.key));

export const wallpaperFitOptions: Array<{ value: WallpaperFit; label: string }> = [
  { value: "cover", label: "填满" },
  { value: "contain", label: "适合" },
  { value: "stretch", label: "拉伸" },
  { value: "repeat", label: "平铺" },
  { value: "pan", label: "推拉摇移" }
];
export const loginBackgroundFitOptions = wallpaperFitOptions.filter((option): option is { value: LoginBackgroundFit; label: string } => option.value !== "pan");
export const loginPositionOptions: Array<{ value: LoginFormPosition; label: string }> = [
  { value: "top", label: "上" },
  { value: "middle", label: "中" },
  { value: "bottom", label: "下" }
];
export interface AppearanceStyleHelpers {
  wallpaperUrl: (path?: string | null) => string;
  wallpaperFitStyle: (fit?: WallpaperFit | null) => { size: string; repeat: string };
  readableTextColor: (hex: string) => string;
  cleanFlashEffectSettings: (input?: FlashEffectSettingsDTO | null) => FlashEffectSettingsDTO;
}

interface UseAppearanceSettingsOptions extends AppearanceStyleHelpers {
  adminMsg: Ref<string>;
  adminAttachments: Ref<AdminAttachmentDTO[]>;
  loadAdminAttachments: () => Promise<void>;
  authMode: Ref<"login" | "register" | "reception">;
  activeTheme: () => ThemeDTO;
  flashEffectStep: Ref<number>;
}

export function useAppearanceSettings(options: UseAppearanceSettingsOptions) {
  const store = useChatStore();
  const { adminMsg } = options;

  const appearanceSection = ref<AppearanceSection>("brand");
  const appearancePreviewOpen = ref(false);
  const appearanceThemeAdvancedOpen = ref(false);
  const appearanceImagePicker = ref<{ field: AppearanceImageField; title: string; fitField?: AppearanceFitField; hint: string } | null>(null);
  const loginAppearanceEdit = ref({
    appTitle: "Team Chat",
    appIconPath: null as string | null,
    loginTitle: "Team Chat",
    loginSubtitle: "轻快、稳定的团队聊天。",
    loginIconPath: null as string | null,
    loginShowIcon: true,
    loginShowSubtitle: true,
    loginBackgroundPath: null as string | null,
    loginFormPosition: "middle" as LoginFormPosition,
    loginBackgroundFit: "cover" as LoginBackgroundFit,
    wallpaperPath: null as string | null,
    wallpaperSource: null as WallpaperSource | null,
    wallpaperFit: "cover" as WallpaperFit,
    wallpaperPanFocusX: 0.5,
    wallpaperPanDirection: "left" as WallpaperPanDirection,
    wallpaperPanSpeed: 0.18,
    parallaxKit: "none",
    parallaxSpeed: 1,
    parallaxKits: cleanParallaxKits(DEFAULT_PARALLAX_KITS),
    registrationEnabled: false,
    bibleSwipeEnabled: true,
    bibleSwipeProtectInteractions: true,
    musicPanelFontSize: 20,
    prayerBubbleMineColor: "#f0fbf1",
    prayerBubbleOtherColor: "#fffaf0"
  });
  const flashEffectEdit = ref<FlashEffectSettingsDTO>({
    colors: ["#fff176", "#ef4444", "#60a5fa", "#6d28d9", "#34d399", "#111827"],
    intervalSeconds: 0.4,
    transitionMode: "smooth"
  });
  const rainbowOrbitEdit = ref(cleanRainbowOrbit());
  const composerPromptsText = ref("");
  const composerPromptIntervalEdit = ref(DEFAULT_COMPOSER_PROMPT_INTERVAL);
  const composerPromptAppearEdit = ref(DEFAULT_COMPOSER_PROMPT_APPEAR);
  const composerPromptDisappearEdit = ref(DEFAULT_COMPOSER_PROMPT_DISAPPEAR);
  const composerPromptGapEdit = ref(DEFAULT_COMPOSER_PROMPT_GAP);
  const defaultThemeDraft = ref("wechat");
  const winterTowerSymbolDraft = ref<"cross" | "star">("cross");
  const customThemesDraft = ref<ThemeDTO[]>([]);
  const customThemeEdit = ref<ThemeDTO>({ id: "", name: "我的主题", font: "system", wallpaper: "shared", palette: editorPalette(defaultPalette) });
  const parallaxLayerInput = ref<HTMLInputElement | null>(null);
  const parallaxLayerUploadBusy = ref(false);

  const backgroundAttachmentOptions = computed(() => options.adminAttachments.value.filter(item =>
    item.kind === "background" && item.exists && item.url &&
    (appearanceImagePicker.value?.field !== "wallpaperPath" || !store.wallpaper?.images.some(image =>
      image.fileName === item.fileName && (image.withdrawn || image.banned)))
  ));
  const appearanceDraftIcon = computed(() => loginAppearanceEdit.value.appIconPath ? options.wallpaperUrl(loginAppearanceEdit.value.appIconPath) : "/images/icon-192.svg");
  const appearanceDraftLoginIcon = computed(() => loginAppearanceEdit.value.loginIconPath ? options.wallpaperUrl(loginAppearanceEdit.value.loginIconPath) : "/images/icon-192.svg");
  const appearanceDraftLoginBackground = computed(() => loginAppearanceEdit.value.loginBackgroundPath);
  const appearanceImagePickerSelection = computed(() => {
    const picker = appearanceImagePicker.value;
    return picker?.field === "wallpaperPath" ? wallpaperDisplayDraft.value.wallpaperPath ?? null
      : picker ? loginAppearanceEdit.value[picker.field] : null;
  });
  const appearanceImagePickerFit = computed(() => {
    const picker = appearanceImagePicker.value;
    return picker?.fitField ? loginAppearanceEdit.value[picker.fitField] : null;
  });
  const appearanceImagePickerFitOptions = computed(() => appearanceImagePicker.value?.fitField === "loginBackgroundFit" ? loginBackgroundFitOptions : wallpaperFitOptions);
  const appearancePreviewLoginStyle = computed(() => {
    const fit = options.wallpaperFitStyle(loginAppearanceEdit.value.loginBackgroundFit);
    return {
      backgroundImage: appearanceDraftLoginBackground.value ? `url(${options.wallpaperUrl(appearanceDraftLoginBackground.value)})` : "none",
      backgroundSize: fit.size,
      backgroundRepeat: fit.repeat
    };
  });
  const wallpaperPanFocusMarkerStyle = computed(() => ({ left: `${cleanWallpaperPanFocusX(loginAppearanceEdit.value.wallpaperPanFocusX) * 100}%` }));
  const wallpaperPanSpeedLabel = computed(() => `${cleanWallpaperPanSpeed(loginAppearanceEdit.value.wallpaperPanSpeed).toFixed(2)}×`);
  const parallaxKitOptions = computed(() => loginAppearanceEdit.value.parallaxKits);
  const draftParallaxKit = computed(() => parallaxKit(loginAppearanceEdit.value.parallaxKits, loginAppearanceEdit.value.parallaxKit));
  const parallaxSpeedLabel = computed(() => `${cleanParallaxSpeed(loginAppearanceEdit.value.parallaxSpeed).toFixed(2)}×`);
  const appearancePreviewFlash = computed(() => options.cleanFlashEffectSettings(flashEffectEdit.value));
  const appearancePreviewFlashColor = computed(() => {
    const colors = appearancePreviewFlash.value.colors;
    return colors[options.flashEffectStep.value % colors.length] || colors[0] || "#fff176";
  });
  const appearancePreviewFlashStyle = computed(() => {
    const interval = `${appearancePreviewFlash.value.intervalSeconds}s`;
    return {
      background: appearancePreviewFlashColor.value,
      color: options.readableTextColor(appearancePreviewFlashColor.value),
      transition: appearancePreviewFlash.value.transitionMode === "smooth" ? `background ${interval} linear, color ${interval} linear` : "none"
    };
  });
  const bundled = computed(() => store.appearance.bundledThemes ?? builtInThemes);
  const appearanceThemeOptions = computed<ThemeDTO[]>(() => [...bundled.value, ...customThemesDraft.value]);
  const themeEditorOpen = ref(false);
  const themeEditorBaseline = ref("");
  const themeEditorDirty = computed(() => themeEditorOpen.value && JSON.stringify(customThemeEdit.value) !== themeEditorBaseline.value);
  const selectedDefaultTheme = computed(() => appearanceThemeOptions.value.find(theme => theme.id === defaultThemeDraft.value) || bundled.value[0]);
  const previewTheme = computed(() => appearanceSection.value === "themes" && themeEditorOpen.value ? customThemeEdit.value : selectedDefaultTheme.value);
  const previewArt = computed(() => resolveResources(previewTheme.value, bundled.value));
  const previewBackground = computed(() => resolveChatBackground(
    { ...loginAppearanceEdit.value, wallpaperSource: appearanceSection.value === "themes" && themeEditorOpen.value ? "theme" : loginAppearanceEdit.value.wallpaperSource ?? undefined },
    store.wallpaper ? { ...store.wallpaper, preference: { mode: "follow" } } : null,
    !!previewArt.value.landscape
  ));
  const previewWallpaperUrl = computed(() => previewBackground.value.source === "image"
    ? options.wallpaperUrl(previewBackground.value.config.wallpaperPath) : "");
  const wallpaperSourceDraft = computed({
    get: () => previewBackground.value.source,
    set: (source: WallpaperSource) => {
      const draft = loginAppearanceEdit.value;
      if (source === "image" && !draft.wallpaperSource && store.wallpaper && store.wallpaper.version !== "legacy") {
        Object.assign(draft, store.wallpaper.shared);
      }
      draft.wallpaperSource = source;
    }
  });
  const wallpaperDisplayDraft = computed({
    get: (): WallpaperConfig => {
      const background = previewBackground.value;
      const config = background.config;
      const autoPan = background.source === "theme" && !loginAppearanceEdit.value.wallpaperSource &&
        config.wallpaperFit !== "pan" && previewArt.value.landscape?.narrowFocus !== undefined;
      return autoPan ? {
        ...config,
        wallpaperFit: "pan",
        wallpaperPanFocusX: previewArt.value.landscape?.narrowFocus ?? config.wallpaperPanFocusX
      } : background.source === "theme" && config.wallpaperFit !== "pan" ? { ...config, wallpaperFit: "cover" } : config;
    },
    set: (config: WallpaperConfig) => {
      Object.assign(loginAppearanceEdit.value, config, {
        wallpaperPath: previewBackground.value.source === "image" ? config.wallpaperPath ?? null : loginAppearanceEdit.value.wallpaperPath,
        wallpaperSource: previewBackground.value.source
      });
    }
  });
  const appearanceThemePreviewStyle = computed(() => ({
    "--skin-font": "system-ui, sans-serif",
    ...themeProperties({ ...previewTheme.value, palette: editorPalette(previewTheme.value.palette) })
  }));
  const customThemeDraftIds = computed(() => new Set(customThemesDraft.value.map((theme) => theme.id)));
  const appearanceAdvancedColorFields = computed(() => colorFields.filter((field) => !primaryColorFieldKeys.has(field.key)));
  const appearanceSavePayload = computed(() => ({
    appTitle: loginAppearanceEdit.value.appTitle,
    appIconPath: loginAppearanceEdit.value.appIconPath,
    loginTitle: loginAppearanceEdit.value.loginTitle,
    loginSubtitle: loginAppearanceEdit.value.loginSubtitle,
    loginIconPath: loginAppearanceEdit.value.loginIconPath,
    loginShowIcon: loginAppearanceEdit.value.loginShowIcon,
    loginShowSubtitle: loginAppearanceEdit.value.loginShowSubtitle,
    loginBackgroundPath: loginAppearanceEdit.value.loginBackgroundPath,
    loginFormPosition: loginAppearanceEdit.value.loginFormPosition,
    loginBackgroundFit: loginAppearanceEdit.value.loginBackgroundFit,
    wallpaperPath: loginAppearanceEdit.value.wallpaperPath,
    wallpaperSource: loginAppearanceEdit.value.wallpaperSource,
    wallpaperFit: loginAppearanceEdit.value.wallpaperFit,
    wallpaperPanFocusX: cleanWallpaperPanFocusX(loginAppearanceEdit.value.wallpaperPanFocusX),
    wallpaperPanDirection: cleanWallpaperPanDirection(loginAppearanceEdit.value.wallpaperPanDirection),
    wallpaperPanSpeed: cleanWallpaperPanSpeed(loginAppearanceEdit.value.wallpaperPanSpeed),
    parallaxKit: loginAppearanceEdit.value.parallaxKit,
    parallaxSpeed: cleanParallaxSpeed(loginAppearanceEdit.value.parallaxSpeed),
    parallaxKits: cleanParallaxKits(loginAppearanceEdit.value.parallaxKits),
    registrationEnabled: loginAppearanceEdit.value.registrationEnabled,
    bibleSwipeEnabled: loginAppearanceEdit.value.bibleSwipeEnabled,
    bibleSwipeProtectInteractions: loginAppearanceEdit.value.bibleSwipeProtectInteractions,
    musicPanelFontSize: cleanMusicPanelFontSize(loginAppearanceEdit.value.musicPanelFontSize),
    prayerBubbleMineColor: loginAppearanceEdit.value.prayerBubbleMineColor,
    prayerBubbleOtherColor: loginAppearanceEdit.value.prayerBubbleOtherColor,
    flashEffect: options.cleanFlashEffectSettings(flashEffectEdit.value),
    defaultTheme: defaultThemeDraft.value,
    winterTowerSymbol: winterTowerSymbolDraft.value,
    customThemes: customThemesDraft.value.map((theme) => ({ ...theme, palette: { ...theme.palette } })),
    rainbowOrbit: cleanRainbowOrbit(rainbowOrbitEdit.value),
    composerPrompts: cleanComposerPrompts(composerPromptsText.value.split("\n")),
    composerPromptIntervalSeconds: cleanComposerPromptIntervalSeconds(composerPromptIntervalEdit.value),
    composerPromptAppearSeconds: cleanComposerPromptAppearSeconds(composerPromptAppearEdit.value),
    composerPromptDisappearSeconds: cleanComposerPromptDisappearSeconds(composerPromptDisappearEdit.value),
    composerPromptGapSeconds: cleanComposerPromptGapSeconds(composerPromptGapEdit.value)
  }));
  const currentAppearancePayload = computed(() => ({
    appTitle: store.appearance.appTitle || "Team Chat",
    appIconPath: store.appearance.appIconPath || null,
    loginTitle: store.appearance.loginTitle || "Team Chat",
    loginSubtitle: store.appearance.loginSubtitle || "",
    loginIconPath: store.appearance.loginIconPath || null,
    loginShowIcon: store.appearance.loginShowIcon !== false,
    loginShowSubtitle: store.appearance.loginShowSubtitle !== false,
    loginBackgroundPath: store.appearance.loginBackgroundPath || null,
    loginFormPosition: store.appearance.loginFormPosition || "middle",
    loginBackgroundFit: store.appearance.loginBackgroundFit || "cover",
    wallpaperPath: store.appearance.wallpaperPath || null,
    wallpaperSource: store.appearance.wallpaperSource || null,
    wallpaperFit: store.appearance.wallpaperFit || "cover",
    wallpaperPanFocusX: cleanWallpaperPanFocusX(store.appearance.wallpaperPanFocusX),
    wallpaperPanDirection: cleanWallpaperPanDirection(store.appearance.wallpaperPanDirection),
    wallpaperPanSpeed: cleanWallpaperPanSpeed(store.appearance.wallpaperPanSpeed),
    parallaxKit: store.appearance.parallaxKit || "none",
    parallaxSpeed: cleanParallaxSpeed(store.appearance.parallaxSpeed),
    parallaxKits: cleanParallaxKits(store.appearance.parallaxKits),
    registrationEnabled: !!store.appearance.registrationEnabled,
    bibleSwipeEnabled: store.appearance.bibleSwipeEnabled !== false,
    bibleSwipeProtectInteractions: store.appearance.bibleSwipeProtectInteractions !== false,
    musicPanelFontSize: cleanMusicPanelFontSize(store.appearance.musicPanelFontSize),
    prayerBubbleMineColor: store.appearance.prayerBubbleMineColor || "#f0fbf1",
    prayerBubbleOtherColor: store.appearance.prayerBubbleOtherColor || "#fffaf0",
    flashEffect: options.cleanFlashEffectSettings(store.appearance.flashEffect),
    defaultTheme: store.appearance.defaultTheme || "wechat",
    winterTowerSymbol: store.appearance.winterTowerSymbol || "cross",
    customThemes: (store.appearance.customThemes || []).map((theme) => ({ ...theme, palette: { ...theme.palette } })),
    rainbowOrbit: cleanRainbowOrbit(store.appearance.rainbowOrbit),
    composerPrompts: cleanComposerPrompts(store.appearance.composerPrompts || []),
    composerPromptIntervalSeconds: cleanComposerPromptIntervalSeconds(store.appearance.composerPromptIntervalSeconds),
    composerPromptAppearSeconds: cleanComposerPromptAppearSeconds(store.appearance.composerPromptAppearSeconds),
    composerPromptDisappearSeconds: cleanComposerPromptDisappearSeconds(store.appearance.composerPromptDisappearSeconds),
    composerPromptGapSeconds: cleanComposerPromptGapSeconds(store.appearance.composerPromptGapSeconds)
  }));
  type AppearancePayload = typeof currentAppearancePayload.value;
  let baseline: AppearancePayload | undefined;
  function changedFields(saved: AppearancePayload | undefined): Partial<AppearancePayload> {
    if (!saved) return {};
    const draft = appearanceSavePayload.value;
    return Object.fromEntries(Object.entries(draft).filter(([key, value]) =>
      JSON.stringify(value) !== JSON.stringify(saved[key as keyof AppearancePayload])));
  }
  const appearanceHasDraftChanges = computed(() => themeEditorDirty.value || Object.keys(changedFields(currentAppearancePayload.value)).length > 0);
  const appearanceSaveBusy = ref(false);

  function setAppearanceDraftImage(field: AppearanceImageField, fileName: string | null, message: string) {
    if (field === "wallpaperPath") {
      wallpaperDisplayDraft.value = { ...wallpaperDisplayDraft.value, wallpaperPath: fileName };
    } else {
      loginAppearanceEdit.value[field] = fileName;
    }
    adminMsg.value = message;
  }

  function openAppearanceImagePicker(field: AppearanceImageField, title: string, hint: string, fitField?: AppearanceFitField) {
    appearanceImagePicker.value = { field, title, hint, fitField };
    void options.loadAdminAttachments().catch(() => undefined);
  }

  function closeAppearanceImagePicker() {
    appearanceImagePicker.value = null;
  }

  async function uploadAppearanceImage(event: Event, url: string, field: AppearanceImageField, failureMessage: string, successMessage: string) {
    const file = (event.target as HTMLInputElement).files?.[0];
    (event.target as HTMLInputElement).value = "";
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(url, { method: "POST", headers: authHeaders(), body: form });
    if (!response.ok) {
      const result = await response.json().catch(() => ({ message: failureMessage }));
      alert(result.message || failureMessage);
      return;
    }
    const result = (await response.json()) as { fileName: string; url?: string };
    setAppearanceDraftImage(field, result.fileName, successMessage);
    await options.loadAdminAttachments().catch(() => undefined);
  }

  async function uploadAppearanceImageForPicker(event: Event) {
    const picker = appearanceImagePicker.value;
    if (!picker) return;
    const uploadConfig: Record<AppearanceImageField, { url: string; failure: string; success: string }> = {
      appIconPath: { url: "/api/admin/appearance/app-icon", failure: "标签页图标上传失败", success: "标签页图标已上传并选入草稿，保存后生效" },
      loginIconPath: { url: "/api/admin/appearance/login-icon", failure: "登录页图标上传失败", success: "登录页图标已上传并选入草稿，保存后生效" },
      loginBackgroundPath: { url: "/api/admin/appearance/login-background", failure: "登录页背景上传失败", success: "登录页背景已上传并选入草稿，保存后生效" },
      wallpaperPath: { url: "/api/admin/appearance/wallpaper", failure: "壁纸上传失败", success: "壁纸已上传并选入草稿，保存后生效" }
    };
    const config = uploadConfig[picker.field];
    await uploadAppearanceImage(event, config.url, picker.field, config.failure, config.success);
  }

  function createParallaxKit() {
    const suffix = `${Date.now().toString(36)}-${randomId().slice(0, 8)}`;
    const kit: ParallaxKitDTO = {
      id: `custom-${suffix}`,
      name: `自定义卷轴 ${loginAppearanceEdit.value.parallaxKits.filter((item) => !item.builtIn).length + 1}`,
      description: "上传透明 PNG，并按从后到前排列图层。",
      credit: "",
      builtIn: false,
      layers: []
    };
    loginAppearanceEdit.value.parallaxKits.push(kit);
    loginAppearanceEdit.value.parallaxKit = kit.id;
    adminMsg.value = "已创建卷轴套件草稿，请上传至少一个图层";
  }

  function deleteParallaxKit(kit: ParallaxKitDTO) {
    if (kit.builtIn || !confirm(`删除卷轴套件“${kit.name}”？已上传的文件仍保留在服务器。`)) return;
    loginAppearanceEdit.value.parallaxKits = loginAppearanceEdit.value.parallaxKits.filter((item) => item.id !== kit.id);
    if (loginAppearanceEdit.value.parallaxKit === kit.id) loginAppearanceEdit.value.parallaxKit = "none";
  }

  function restoreBuiltInParallaxKit() {
    const defaultKit = cleanParallaxKits(DEFAULT_PARALLAX_KITS).find((kit) => kit.id === "rural");
    if (!defaultKit) return;
    const index = loginAppearanceEdit.value.parallaxKits.findIndex((kit) => kit.id === "rural");
    if (index >= 0) loginAppearanceEdit.value.parallaxKits.splice(index, 1, defaultKit);
    else loginAppearanceEdit.value.parallaxKits.unshift(defaultKit);
    loginAppearanceEdit.value.parallaxKit = "rural";
    adminMsg.value = "乡野河谷已恢复官方层序和速度草稿";
  }

  function moveParallaxLayer(index: number, direction: -1 | 1) {
    const kit = draftParallaxKit.value;
    const target = index + direction;
    if (!kit || target < 0 || target >= kit.layers.length) return;
    const [layer] = kit.layers.splice(index, 1);
    if (layer) kit.layers.splice(target, 0, layer);
  }

  function removeParallaxLayer(index: number) {
    const kit = draftParallaxKit.value;
    if (!kit) return;
    kit.layers.splice(index, 1);
  }

  function pickParallaxLayer() {
    if (!draftParallaxKit.value) createParallaxKit();
    parallaxLayerInput.value?.click();
  }

  async function uploadParallaxLayer(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    const kit = draftParallaxKit.value;
    if (!file || !kit || parallaxLayerUploadBusy.value) return;
    parallaxLayerUploadBusy.value = true;
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/api/admin/parallax/${encodeURIComponent(kit.id)}/layers`, { method: "POST", headers: authHeaders(), body: form });
      if (!response.ok) {
        const result = await response.json().catch(() => ({ message: "卷轴图层上传失败" }));
        throw new Error(result.message || "卷轴图层上传失败");
      }
      const result = (await response.json()) as { layer: ParallaxLayerDTO; size: { width: number; height: number } };
      kit.layers.push(result.layer);
      adminMsg.value = `已上传 ${result.layer.name}（${result.size.width}×${result.size.height}），保存外观后生效`;
    } catch (error) {
      alert(error instanceof Error ? error.message : "卷轴图层上传失败");
    } finally {
      parallaxLayerUploadBusy.value = false;
    }
  }

  function selectAppearanceImage(fileName: string) {
    const picker = appearanceImagePicker.value;
    if (!picker) return;
    const image = backgroundAttachmentOptions.value.find((item) => item.fileName === fileName);
    if (!image) return;
    setAppearanceDraftImage(picker.field, image.fileName, "已选择图片草稿，保存后生效");
  }

  function setWallpaperPanFocus(event: MouseEvent) {
    const image = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLImageElement>("img");
    if (!image) return;
    const rect = image.getBoundingClientRect();
    if (rect.width <= 0) return;
    loginAppearanceEdit.value.wallpaperPanFocusX = cleanWallpaperPanFocusX((event.clientX - rect.left) / rect.width);
  }

  function clearAppearancePickerImage() {
    const picker = appearanceImagePicker.value;
    if (!picker) return;
    const labels: Record<AppearanceImageField, string> = {
      appIconPath: "标签页图标已在草稿中恢复默认，保存后生效",
      loginIconPath: "登录页图标已从草稿移除，保存后生效",
      loginBackgroundPath: "登录页背景已从草稿移除，保存后生效",
      wallpaperPath: "聊天室壁纸已从草稿移除，保存后生效"
    };
    setAppearanceDraftImage(picker.field, null, labels[picker.field]);
  }

  function resetThemeEditor() {
    themeEditorOpen.value = true;
    customThemeEdit.value = { font: "system", wallpaper: "shared", ...options.activeTheme(), id: "", name: "我的主题", palette: editorPalette(options.activeTheme().palette) };
    themeEditorBaseline.value = JSON.stringify(customThemeEdit.value);
  }

  function abandonAppearanceDraft() {
    syncLoginAppearanceEdit();
    themeEditorOpen.value = false;
    appearanceImagePicker.value = null;
  }

  function syncLoginAppearanceEdit(preserveDraft = false) {
    const local = preserveDraft ? changedFields(baseline) : {};
    baseline = currentAppearancePayload.value;
    const {
      flashEffect, defaultTheme, winterTowerSymbol, customThemes, rainbowOrbit, composerPrompts,
      composerPromptIntervalSeconds, composerPromptAppearSeconds, composerPromptDisappearSeconds, composerPromptGapSeconds,
      ...login
    } = { ...baseline, ...local };
    loginAppearanceEdit.value = { ...login, parallaxKits: cleanParallaxKits(login.parallaxKits) };
    flashEffectEdit.value = { ...flashEffect, colors: [...flashEffect.colors] };
    defaultThemeDraft.value = defaultTheme;
    winterTowerSymbolDraft.value = winterTowerSymbol;
    customThemesDraft.value = customThemes.map(theme => ({ ...theme, palette: { ...theme.palette } }));
    rainbowOrbitEdit.value = cleanRainbowOrbit(rainbowOrbit);
    if (!preserveDraft || JSON.stringify(cleanComposerPrompts(composerPromptsText.value.split("\n"))) !== JSON.stringify(composerPrompts)) {
      composerPromptsText.value = composerPrompts.join("\n");
    }
    composerPromptIntervalEdit.value = composerPromptIntervalSeconds;
    composerPromptAppearEdit.value = composerPromptAppearSeconds;
    composerPromptDisappearEdit.value = composerPromptDisappearSeconds;
    composerPromptGapEdit.value = composerPromptGapSeconds;
    if (customThemeEdit.value.id && !customThemesDraft.value.some((theme) => theme.id === customThemeEdit.value.id)) themeEditorOpen.value = false;
    if (!store.appearance.registrationEnabled && options.authMode.value === "register") options.authMode.value = "login";
  }

  function addFlashColor() {
    if (flashEffectEdit.value.colors.length >= 10) return;
    flashEffectEdit.value.colors.push(flashEffectEdit.value.colors[flashEffectEdit.value.colors.length - 1] || "#fff176");
  }

  function removeFlashColor(index: number) {
    if (flashEffectEdit.value.colors.length <= 1) return;
    flashEffectEdit.value.colors.splice(index, 1);
  }

  async function saveLoginAppearance() {
    if (appearanceSaveBusy.value || themePackBusy.value) return;
    if (themeEditorDirty.value && !saveCustomTheme()) return;
    const changes = changedFields(currentAppearancePayload.value);
    if (!Object.keys(changes).length) return;
    if (loginAppearanceEdit.value.wallpaperSource === "image" && !previewWallpaperUrl.value &&
        (changes.wallpaperSource !== undefined || changes.wallpaperPath !== undefined)) {
      adminMsg.value = "请选择全站壁纸，或改用其他来源";
      return;
    }
    if (loginAppearanceEdit.value.wallpaperSource === "parallax" && !draftParallaxKit.value?.layers.length &&
        (changes.wallpaperSource !== undefined || changes.parallaxKit !== undefined || changes.parallaxKits !== undefined)) {
      adminMsg.value = "请选择至少有一个图层的卷轴套件，或改用其他来源";
      return;
    }
    appearanceSaveBusy.value = true;
    adminMsg.value = "";
    try {
      const result = await api<{ appearance: AppearanceDTO }>("/api/admin/appearance", {
        method: "POST", body: JSON.stringify({
          ...changes,
          customThemes: changes.customThemes?.map(({ resources: _resources, ...theme }) => theme)
        })
      });
      store.appearance = result.appearance;
      syncLoginAppearanceEdit();
      adminMsg.value = "";
    } catch (error) {
      adminMsg.value = error instanceof Error ? error.message : "保存失败，请重试";
    } finally {
      appearanceSaveBusy.value = false;
    }
  }

  function editTheme(theme: ThemeDTO) {
    const isBuiltIn = bundled.value.some((item) => item.id === theme.id);
    customThemeEdit.value = {
      font: "system", wallpaper: "shared", ...theme,
      id: isBuiltIn ? "" : theme.id,
      name: isBuiltIn ? `${theme.name}副本` : theme.name,
      palette: editorPalette(theme.palette)
    };
    themeEditorBaseline.value = JSON.stringify(customThemeEdit.value);
    themeEditorOpen.value = true;
    adminMsg.value = isBuiltIn ? "已用内置主题填充草稿，可另存为自定义主题" : "正在编辑自定义主题草稿";
  }

  function saveCustomTheme() {
    const id = customThemeEdit.value.id || themeSlug(customThemeEdit.value.name);
    if (!customThemeEdit.value.id && (bundled.value.some(item => item.id === id) || customThemesDraft.value.some(item => item.id === id))) {
      adminMsg.value = "已有同名主题，请换一个名称或编辑原主题";
      return;
    }
    if (!customThemeEdit.value.id && customThemesDraft.value.length >= 24) {
      adminMsg.value = "最多可以保存 24 个自定义主题";
      return;
    }
    const theme: ThemeDTO = {
      ...customThemeEdit.value,
      id,
      name: customThemeEdit.value.name.trim() || "自定义主题",
      palette: { ...customThemeEdit.value.palette }
    };
    const existing = customThemesDraft.value;
    customThemesDraft.value = existing.some((item) => item.id === id) ? existing.map((item) => (item.id === id ? theme : item)) : [...existing, theme];
    customThemeEdit.value = { ...theme, palette: { ...theme.palette } };
    themeEditorOpen.value = false;
    adminMsg.value = "主题已加入草稿";
    return true;
  }

  const themePackBusy = ref(false);
  async function transferTheme(input: File | ThemeDTO) {
    if (themePackBusy.value || appearanceSaveBusy.value) return;
    themePackBusy.value = true;
    adminMsg.value = "";
    try {
      if (!(input instanceof File)) {
        await exportThemeArchive(input, bundled.value);
        return;
      }
      const theme = await uploadThemeArchive(input);
      const existing = customThemesDraft.value.find(item => item.id === theme.id);
      if (existing) {
        if (!confirm(`替换主题“${existing.name}”的草稿？保存外观后，使用它的成员将同步更新。`)) return;
        customThemesDraft.value = customThemesDraft.value.map(item => item.id === theme.id ? theme : item);
      } else {
        if (customThemesDraft.value.length >= 24) throw new Error("最多可以保存 24 个自定义主题");
        customThemesDraft.value = [...customThemesDraft.value, theme];
      }
      editTheme(theme);
      adminMsg.value = "已导入主题草稿。可预览或调整配色，保存外观后生效。";
    } catch (error) {
      adminMsg.value = error instanceof Error ? error.message : "主题包处理失败";
    } finally {
      themePackBusy.value = false;
    }
  }

  function deleteCustomTheme(theme: ThemeDTO) {
    if (!confirm(`删除主题“${theme.name}”的草稿？保存外观后，使用该主题的成员会回到默认主题。`)) return;
    customThemesDraft.value = customThemesDraft.value.filter((item) => item.id !== theme.id);
    if (defaultThemeDraft.value === theme.id) defaultThemeDraft.value = "wechat";
    if (customThemeEdit.value.id === theme.id) themeEditorOpen.value = false;
    adminMsg.value = "主题已从草稿移除，保存外观后生效";
  }

  return {
    appearanceSection,
    appearancePreviewOpen,
    appearanceThemeAdvancedOpen,
    appearanceImagePicker,
    loginAppearanceEdit,
    flashEffectEdit,
    rainbowOrbitEdit,
    composerPromptsText,
    composerPromptIntervalEdit,
    composerPromptAppearEdit,
    composerPromptDisappearEdit,
    composerPromptGapEdit,
    defaultThemeDraft,
    winterTowerSymbolDraft,
    customThemesDraft,
    customThemeEdit,
    parallaxLayerInput,
    parallaxLayerUploadBusy,
    backgroundAttachmentOptions,
    appearanceDraftIcon,
    appearanceDraftLoginIcon,
    appearanceDraftLoginBackground,
    appearanceImagePickerSelection,
    appearanceImagePickerFit,
    appearanceImagePickerFitOptions,
    appearancePreviewLoginStyle,
    previewBackground,
    previewWallpaperUrl,
    wallpaperSourceDraft,
    wallpaperDisplayDraft,
    wallpaperPanFocusMarkerStyle,
    wallpaperPanSpeedLabel,
    parallaxKitOptions,
    draftParallaxKit,
    parallaxSpeedLabel,
    appearancePreviewFlash,
    appearancePreviewFlashColor,
    appearancePreviewFlashStyle,
    appearanceThemePreviewStyle,
    previewTheme,
    previewArt,
    selectedDefaultTheme,
    themeEditorOpen,
    appearanceSaveBusy,
    appearanceThemeOptions,
    customThemeDraftIds,
    bundled,
    themePackBusy,
    transferTheme,
    appearanceAdvancedColorFields,
    appearanceSavePayload,
    currentAppearancePayload,
    appearanceHasDraftChanges,
    setAppearanceDraftImage,
    openAppearanceImagePicker,
    closeAppearanceImagePicker,
    uploadAppearanceImage,
    uploadAppearanceImageForPicker,
    createParallaxKit,
    deleteParallaxKit,
    restoreBuiltInParallaxKit,
    moveParallaxLayer,
    removeParallaxLayer,
    pickParallaxLayer,
    uploadParallaxLayer,
    selectAppearanceImage,
    setWallpaperPanFocus,
    clearAppearancePickerImage,
    abandonAppearanceDraft,
    syncLoginAppearanceEdit,
    addFlashColor,
    removeFlashColor,
    saveLoginAppearance,
    editTheme,
    resetThemeEditor,
    saveCustomTheme,
    deleteCustomTheme
  };
}
