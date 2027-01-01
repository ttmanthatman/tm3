import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { readClientStyles } from "./stylesManifest";

const css = readClientStyles();
const app = fs.readFileSync(new URL("./App.vue", import.meta.url), "utf8");
const store = fs.readFileSync(new URL("./store.ts", import.meta.url), "utf8");
const lyricsHeader = fs.readFileSync(new URL("./components/MusicLyricsHeader.vue", import.meta.url), "utf8");
const bibleWorkspace = fs.readFileSync(new URL("./components/BibleWorkspace.vue", import.meta.url), "utf8");
const bibleToolbarActions = fs.readFileSync(new URL("./features/bible/BibleToolbarActions.vue", import.meta.url), "utf8");
const bibleHomePane = fs.readFileSync(new URL("./features/bible/BibleHomePane.vue", import.meta.url), "utf8");
const biblePreferencesDialog = fs.readFileSync(new URL("./features/bible/BiblePreferencesDialog.vue", import.meta.url), "utf8");
const bibleSearchHistory = fs.readFileSync(new URL("./features/bible/BibleSearchHistory.vue", import.meta.url), "utf8");
const bibleReaderPane = fs.readFileSync(new URL("./components/BibleReaderPane.vue", import.meta.url), "utf8");
const overflowMarquee = fs.readFileSync(new URL("./components/OverflowMarquee.vue", import.meta.url), "utf8");
const inlineAudioPlayer = fs.readFileSync(new URL("./components/InlineAudioPlayer.vue", import.meta.url), "utf8");
const appMenu = fs.readFileSync(new URL("./components/AppMenu.vue", import.meta.url), "utf8");
const appMenuItem = fs.readFileSync(new URL("./components/AppMenuItem.vue", import.meta.url), "utf8");
const appModal = fs.readFileSync(new URL("./components/ui/AppModal.vue", import.meta.url), "utf8");
const modalStack = fs.readFileSync(new URL("./components/ui/modalStack.ts", import.meta.url), "utf8");
const appButton = fs.readFileSync(new URL("./components/ui/AppButton.vue", import.meta.url), "utf8");
const confirmDialog = fs.readFileSync(new URL("./components/ui/ConfirmDialog.vue", import.meta.url), "utf8");
const appField = fs.readFileSync(new URL("./components/ui/AppField.vue", import.meta.url), "utf8");
const avatarImage = fs.readFileSync(new URL("./components/ui/AvatarImage.vue", import.meta.url), "utf8");
const channelIcon = fs.readFileSync(new URL("./components/ui/ChannelIcon.vue", import.meta.url), "utf8");
const messageRow = fs.readFileSync(new URL("./features/messages/MessageRow.vue", import.meta.url), "utf8");
const storyInteractions = fs.readFileSync(new URL("./features/stories/StoryInteractions.vue", import.meta.url), "utf8");
const storiesCss = fs.readFileSync(new URL("./features/stories/stories.css", import.meta.url), "utf8");
const composerBar = fs.readFileSync(new URL("./features/composer/ComposerBar.vue", import.meta.url), "utf8");
const uploadsLogic = fs.readFileSync(new URL("./features/uploads/useUploads.ts", import.meta.url), "utf8");
const dropZoneLogic = fs.readFileSync(new URL("./features/uploads/useDropZone.ts", import.meta.url), "utf8");
const storyComposer = fs.readFileSync(new URL("./features/stories/StoryComposer.vue", import.meta.url), "utf8");
const storyWorkspace = fs.readFileSync(new URL("./features/stories/StoryWorkspace.vue", import.meta.url), "utf8");
const listenControl = fs.readFileSync(new URL("./features/listen/ListenControl.vue", import.meta.url), "utf8");
const chatHeader = fs.readFileSync(new URL("./features/chat/ChatHeader.vue", import.meta.url), "utf8");
const adminAccountsPage = fs.readFileSync(new URL("./features/admin/AdminAccountsPage.vue", import.meta.url), "utf8");
const adminPanel = fs.readFileSync(new URL("./features/admin/AdminPanel.vue", import.meta.url), "utf8");
const settingsPanel = fs.readFileSync(new URL("./features/settings/SettingsPanel.vue", import.meta.url), "utf8");
const adminAccountsLogic = fs.readFileSync(new URL("./features/admin/useAdminAccounts.ts", import.meta.url), "utf8");
const accountSettingsLogic = fs.readFileSync(new URL("./features/settings/useAccountSettings.ts", import.meta.url), "utf8");
const musicPlayer = fs.readFileSync(new URL("./features/music/useMusicPlayer.ts", import.meta.url), "utf8");
const musicManager = fs.readFileSync(new URL("./features/music/MusicManager.vue", import.meta.url), "utf8");
const musicMiniPanel = fs.readFileSync(new URL("./features/music/MusicMiniPanel.vue", import.meta.url), "utf8");
const musicSleepTimer = fs.readFileSync(new URL("./features/music/useMusicSleepTimer.ts", import.meta.url), "utf8");
const musicScoreLibraryService = fs.readFileSync(new URL("../server/services/musicScoreLibrary.ts", import.meta.url), "utf8");
const receptionManager = fs.readFileSync(new URL("./features/reception/ReceptionManager.vue", import.meta.url), "utf8");
const prayerUpdateEditor = fs.readFileSync(new URL("./features/prayer/PrayerUpdateEditor.vue", import.meta.url), "utf8");
const graceCard = fs.readFileSync(new URL("./features/grace/GraceCard.vue", import.meta.url), "utf8");
const relatedVersesPanel = fs.readFileSync(new URL("./features/prayer/RelatedVersesPanel.vue", import.meta.url), "utf8");
const channelEditorDialog = fs.readFileSync(new URL("./features/channels/ChannelEditorDialog.vue", import.meta.url), "utf8");
const memberPickerDialog = fs.readFileSync(new URL("./features/channels/MemberPickerDialog.vue", import.meta.url), "utf8");
const ownerTransferDialog = fs.readFileSync(new URL("./features/channels/OwnerTransferDialog.vue", import.meta.url), "utf8");
const pinnedMessageEditor = fs.readFileSync(new URL("./features/chat/PinnedMessageEditor.vue", import.meta.url), "utf8");
const pinnedMessageViewer = fs.readFileSync(new URL("./features/chat/PinnedMessageViewer.vue", import.meta.url), "utf8");
const notificationPromptDialog = fs.readFileSync(new URL("./features/settings/NotificationPromptDialog.vue", import.meta.url), "utf8");
const appearanceImagePicker = fs.readFileSync(new URL("./features/admin/AppearanceImagePicker.vue", import.meta.url), "utf8");
const forwardActionSheet = fs.readFileSync(new URL("./features/messages/ForwardActionSheet.vue", import.meta.url), "utf8");
const mediaPreviewModal = fs.readFileSync(new URL("./features/messages/MediaPreviewModal.vue", import.meta.url), "utf8");
const server = [
  fs.readFileSync(new URL("../server/index.ts", import.meta.url), "utf8"),
  fs.readFileSync(new URL("../server/routes/music.ts", import.meta.url), "utf8"),
  fs.readFileSync(new URL("../server/routes/auth.ts", import.meta.url), "utf8"),
  fs.readFileSync(new URL("../server/routes/adminLogs.ts", import.meta.url), "utf8"),
  fs.readFileSync(new URL("../server/fileResponses.ts", import.meta.url), "utf8")
].join("\n");
const adminUpdateRoutes = fs.readFileSync(new URL("../server/routes/adminUpdate.ts", import.meta.url), "utf8");
const selfUpdateScript = fs.readFileSync(new URL("../../scripts/self-update.sh", import.meta.url), "utf8");

test("narrow viewports always switch the chat shell to one column", () => {
  assert.doesNotMatch(css, /@media \(max-width: 760px\) and \((?:hover|pointer):/);
  assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.app-shell \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\);/);
});

test("grace cards reuse prayer-card structure and expose the requested actions without the old footer", () => {
  assert.match(graceCard, /class="prayer-card grace-card"/);
  assert.match(graceCard, />为此感恩<\/button>/);
  assert.match(graceCard, />编辑卡片<\/button>/);
  assert.match(graceCard, />撤回<\/button>/);
  assert.doesNotMatch(graceCard, /收藏这一份恩典，也把盼望留给彼此/);
  assert.match(graceCard, /<RelatedVersesPanel/);
  assert.match(app, /<RelatedVersesPanel[\s\S]*?:suggestions="prayerAiSuggestions\(row\.message\)"/);
  assert.match(relatedVersesPanel, /也许相关的经文/);
  assert.match(app, />无需继续代祷<\/button>/);
  assert.match(app, />更新动态<\/button>/);
  assert.match(css, /\.grace-channel-subrow \.channel-icon\.grace-favorites-icon \{[\s\S]*?width: 30px;[\s\S]*?height: 30px;/);
  assert.match(css, /\.message-row\.mine \.grace-bubble \{[\s\S]*?background:/);
});

test("reception management stays off the chat startup path and keeps readable controls", () => {
  assert.match(app, /<ReceptionManager\s+v-if="showReceptionManager"/);
  assert.match(receptionManager, /placeholder="可用中文、字母，或至少 6 位数字"/);
  assert.match(receptionManager, /\.create-card input,\s*\.create-card select,\s*\.room-settings input,\s*\.room-settings select\s*\{[^}]*font-size:\s*16px;/);
  assert.match(receptionManager, /emit\("created", result\.channel\)/);
  assert.match(app, /@created="handleReceptionCreated"[\s\S]*?@updated="handleReceptionUpdated"[\s\S]*?@deleted="handleReceptionDeleted"/);
  assert.match(store, /socket\.on\("reception:closed", \(\) => \{\s*if \(!this\.account\?\.isGuest\)/);
});

test("reception invitations use a dedicated visitor-only route", () => {
  assert.match(receptionManager, /\/api\/reception\/rooms\/\$\{room\.id\}\/invitation/);
  assert.match(receptionManager, /复制邀请链接/);
  assert.match(app, /window\.location\.pathname\.match\(\/\^\\\/visit\\\//);
  assert.match(app, /v-if="!isReceptionInviteRoute"[\s\S]*?持来访口令进入/);
  assert.match(app, /receptionInviteToken \|\| undefined/);
  assert.match(app, /window\.history\.replaceState\(\{\}, "", "\/"\)/);
});

test("the message viewport and composer occupy separate chat grid rows", () => {
  const chatPaneRule = css.match(/\.chat-pane \{([^}]*)\}/)?.[1] ?? "";
  const messageNoticeRule = css.match(/^\.message-notice-bar \{([^}]*)\}/m)?.[1] ?? "";
  const messagesRule = css.match(/\.messages-viewport \{([^}]*)\}/)?.[1] ?? "";
  const composerRule = css.match(/\.composer \{([^}]*)\}/)?.[1] ?? "";

  assert.match(chatPaneRule, /grid-template-rows: auto auto auto auto auto minmax\(0, 1fr\) auto;/);
  assert.match(messageNoticeRule, /grid-row: 5;/);
  assert.match(messagesRule, /grid-row: 6;/);
  assert.match(composerRule, /grid-row: 7;/);
});

test("Bible minus-one workspace keeps both search modes and the full catalog available", () => {
  assert.match(app, /<BibleWorkspace[\s\S]*?:send-text="sendBibleText"[\s\S]*?@close="closeBibleWorkspace"/);
  assert.match(app, /createBibleSwipeNavigation\([\s\S]*?direction: "right"[\s\S]*?navigate: openBibleWorkspace/);
  assert.match(bibleWorkspace, /createBibleSwipeNavigation\([\s\S]*?direction: "left"[\s\S]*?navigate: \(\) => emit\("close"\)/);
  assert.match(chatHeader, /class="icon-btn bible-header-trigger"[\s\S]*?@click="openBibleWorkspace"/);
  assert.doesNotMatch(css, /@media \(max-width: 760px\) \{[\s\S]*?\.bible-header-trigger \{[\s\S]*?display: none;/);
  assert.match(bibleWorkspace, /<BibleHomePane[\s\S]*?@state="updateHomeState/);
  assert.match(bibleHomePane, />主题检索<[\s\S]*?>文本检索</);
  assert.match(bibleHomePane, /catalog\.oldTestament[\s\S]*?catalog\.newTestament/);
  assert.doesNotMatch(bibleHomePane, /bibleBookSection/);
  assert.doesNotMatch(bibleHomePane, /旧约39卷 · 新约27卷|目录与检索|<BiblePaneHeader/);
  assert.doesNotMatch(bibleHomePane, /按目录分部标色/);
  assert.match(bibleHomePane, /<strong>\{\{ book\.name \}\}<\/strong>\s*<small>\{\{ book\.chapterCount \}\}章<\/small>/);
  assert.match(bibleHomePane, /verseSegments\(item\.verse\.text, item\.matches\)[\s\S]*?<mark v-if="segment\.highlighted">/);
  assert.match(bibleReaderPane, /scrollTop < 220[\s\S]*?loadChapter\(first - 1, true\)[\s\S]*?loadChapter\(last \+ 1\)/);
  assert.match(bibleWorkspace, /loadBibleWorkspaceState[\s\S]*?saveBibleWorkspaceState/);
  assert.match(bibleHomePane, /<BibleSearchHistory[\s\S]*?@select="restoreSearchHistory"/);
  assert.match(bibleSearchHistory, />搜索历史<[\s\S]*?>清空</);
  assert.match(bibleHomePane, /matchingTopicHistory[\s\S]*?查看历史[\s\S]*?追加生成/);
  assert.match(app, /<BibleWorkspace[\s\S]*?:account-id="store\.account\?\.id \|\| 0"/);
  assert.match(app, /class="inline-bible-reader-link"[\s\S]*?openBibleReferenceInWorkspace/);
  assert.match(bibleWorkspace, /defineExpose\(\{[\s\S]*?openLookupContext,[\s\S]*?openSession,[\s\S]*?openCopyworkContext,[\s\S]*?startAudioFromLookups,[\s\S]*?playAudioItems,[\s\S]*?audio: bibleAudio,[\s\S]*?bibleAudioTeleprompter,[\s\S]*?toggleBibleAudio: handleBibleAudioToggle,[\s\S]*?stopBibleAudio: \(\) => bibleAudio\.stop\(\)[\s\S]*?\}\)/);
  assert.match(bibleReaderPane, /linkedTargetVerseKeys[\s\S]*?isTargetVerse/);
  assert.match(bibleWorkspace, /let catalogLoadPromise: Promise<void> \| null = null/);
  assert.match(bibleWorkspace, /if \(catalogLoadPromise\) \{[\s\S]*?await catalogLoadPromise;[\s\S]*?return;/);
});

test("Bible reader offers per-pane jumps and replaces the resource glyph with split controls", () => {
  assert.match(bibleReaderPane, /aria-label="选择圣经书卷"[\s\S]*?aria-label="选择章节"[\s\S]*?aria-label="选择经节"/);
  assert.match(bibleWorkspace, /paneCount: panes\.value\.length[\s\S]*?#workspaceTools>[\s\S]*?<BibleToolbarActions/);
  assert.match(bibleReaderPane, /class="bible-pane-toolbar"[\s\S]*?<slot name="workspaceTools"/);
  assert.match(bibleToolbarActions, /:disabled="paneCount >= MAX_BIBLE_PANES"[\s\S]*?aria-label="paneCount >= MAX_BIBLE_PANES[\s\S]*?<PanelsTopLeft/);
  assert.doesNotMatch(bibleToolbarActions, />资</);
  assert.doesNotMatch(bibleWorkspace, />资</);
  assert.match(bibleWorkspace, /MAX_BIBLE_PANES[\s\S]*?BibleReaderPane[\s\S]*?bible-pane-separator/);
  assert.match(bibleReaderPane, /suppressReaderScrollUntil = Date\.now\(\) \+ 500/);
  assert.match(bibleReaderPane, /Date\.now\(\) < suppressReaderScrollUntil/);
  assert.match(bibleReaderPane, /anchorAfter !== undefined[\s\S]*?preservedScrollTop\(scroller\.scrollTop, anchorBefore, anchorAfter\)/);
});

test("user administration uses a searchable master-detail layout with guarded destructive actions", () => {
  assert.match(adminPanel, /<AdminAccountsPage v-else-if="adminPage === 'users'" @message="adminMsg = \$event" \/>/);
  assert.doesNotMatch(app, /\/api\/admin\/accounts/);
  assert.match(adminAccountsLogic, /adminAccountDeleteConfirmation[\s\S]*?警告：确定删除用户[\s\S]*?method: "DELETE"/);
  assert.match(adminAccountsPage, /class="admin-account-list-pane"[\s\S]*?class="admin-account-detail-pane"/);
  assert.match(adminAccountsPage, /placeholder="搜索用户……"[\s\S]*?data-testid="admin-account-row"/);
  assert.match(adminAccountsPage, /v-if="account\.id === store\.account\?\.id">当前账号/);
  assert.match(adminAccountsPage, /v-if="passwordOpen" class="admin-password-reset"/);
  assert.match(adminAccountsPage, /class="mini-btn danger-action"[\s\S]*?:disabled="!canDeleteAccount\(selectedAccount\) \|\| deletingAccountId !== null"/);
  assert.doesNotMatch(adminAccountsPage, /v-for="account in accounts"[\s\S]*?type="password"/);
  assert.match(css, /\.admin-accounts-workspace \{[\s\S]*?grid-template-columns: minmax\(250px, 31%\) minmax\(0, 1fr\);/);
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*?\.admin-accounts-page\.mobile-detail-open \.admin-account-list-pane[\s\S]*?display: none;/);
});

test("chat subtitles scroll only when their rendered text overflows", () => {
  assert.match(chatHeader, /<OverflowMarquee[\s\S]*?:text="chatSubtitleText"/);
  assert.match(overflowMarquee, /contentElement\.scrollWidth - viewportElement\.clientWidth/);
  assert.match(overflowMarquee, /new ResizeObserver\(measureOverflow\)/);
  assert.match(overflowMarquee, /chatSubtitleMarquee[\s\S]*?translateX\(calc\(0px - var\(--overflow-distance\)\)\)/);
});

test("mobile drawers stay above the chat header and their scrim", () => {
  assert.match(css, /\.chat-head \{[\s\S]*?z-index: 21;/);
  assert.match(css, /\.scrim \{[\s\S]*?z-index: 22;/);
  assert.match(css, /\.member-pane \{[\s\S]*?z-index: 23;/);
  assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.channel-pane \{[\s\S]*?z-index: 23;/);
});

test("pinned notices stay above chat content and retain their modal layer", () => {
  assert.match(css, /\.chat-pane > :where\(:not\(\.wallpaper-pan-background\):not\(\.parallax-background\):not\(\.modal-shell\):not\(\.music-lyrics-header\)\) \{[\s\S]*?z-index: 1;/);
  assert.match(css, /\.pinned-view-shell \{[\s\S]*?z-index: 50;/);
  assert.match(pinnedMessageViewer, /class="modal-shell pinned-view-shell"[\s\S]*?class="primary-btn pinned-ack-btn"/);
});

test("panning wallpaper stays on its own compositor layer during mobile scrolling", () => {
  assert.match(app, /"--wallpaper-image": hasWallpaper\.value && !wallpaperPanActive\.value/);
  assert.doesNotMatch(app, /"--wallpaper-position": wallpaperPanActive\.value/);
  assert.match(app, /v-if="wallpaperPanActive"[\s\S]*?class="wallpaper-pan-background"[\s\S]*?:style="wallpaperPanLayerStyle"/);
  assert.match(app, /wallpaperPanImageWidth\.value = (?:next|bounds)\.imageWidth/g);
  assert.match(app, /pendingReadPositionRestore\.value \|\| loadingHistoryFromScroll \|\| loadingNewerFromScroll \|\| activeReadAnchor/);
  assert.match(css, /\.wallpaper-pan-background \{[\s\S]*?position: absolute;[\s\S]*?backface-visibility: hidden;[\s\S]*?will-change: transform;/);
  assert.match(css, /\.chat-pane > :where\(:not\(\.wallpaper-pan-background\):not\(\.parallax-background\)\) \{[\s\S]*?width: 100%;[\s\S]*?max-width: 100%;/);
});

test("music playback freezes panning wallpaper while keeping the song glyph spinning", () => {
  assert.match(app, /'music-low-power': musicPlaying && wallpaperPanActive/);
  assert.match(app, /'playback-paused': musicPlaying/);
  assert.match(app, /shouldAdvanceWallpaperPan\(\{[\s\S]*?musicPlaying: musicPlaying\.value/);
  assert.match(css, /\.wallpaper-pan-background\.ready:not\(\.playback-paused\) \{[\s\S]*?will-change: transform;/);
  assert.match(css, /\.music-player-trigger\.spinning \.music-player-glyph \{[\s\S]*?animation: musicDiscSpin/);
  assert.doesNotMatch(css, /\.app-shell\.music-low-power \.music-player-trigger\.spinning \.music-player-glyph/);
});

test("panning wallpaper stays visible while its dimensions load and retries transient failures", () => {
  const wallpaperPanCss = css.match(/\.wallpaper-pan-background \{([^}]*)\}/)?.[1] || "";
  assert.match(app, /const wallpaperPanImage = ref<HTMLImageElement \| null>\(null\)/);
  assert.match(app, /const wallpaperPanLayerStyle = computed\(\(\) => wallpaperPanReady\.value[\s\S]*?width: "100%"/);
  assert.match(app, /ref="wallpaperPanImage"[\s\S]*?:src="wallpaperPanImageSource"[\s\S]*?@load="handleWallpaperPanImageLoad"[\s\S]*?@error="handleWallpaperPanImageError"/);
  assert.match(app, /function handleWallpaperPanImageError[\s\S]*?wallpaperPanRetryKey\.value = attempt/);
  assert.doesNotMatch(app, /const image = new Image\(\)/);
  assert.match(wallpaperPanCss, /object-fit: cover;/);
  assert.doesNotMatch(wallpaperPanCss, /opacity: 0;/);
});

test("panning wallpaper re-observes the chat pane whenever the pane element mounts", () => {
  assert.match(app, /watch\(\s*chatPane,[\s\S]*?observeWallpaperPanViewport\(\);[\s\S]*?await resetWallpaperPan\(\)/);
});

test("appearance image picker previews uploaded backgrounds through the public route", () => {
  assert.match(appearanceImagePicker, /v-for="image in images"[\s\S]*?:src="wallpaperUrl\(image\.fileName\)"/);
  assert.doesNotMatch(appearanceImagePicker, /v-for="image in images"[\s\S]*?:src="image\.url"/);
});

test("new-message jump is a compact translucent arrow centered above the composer", () => {
  assert.match(app, /class="new-message-jump"[\s\S]*?aria-label="跳到最新消息"[\s\S]*?<ArrowDown/);
  assert.doesNotMatch(app, /<ArrowDown :size="16" \/>\{\{ hasUnreadMessages/);
  assert.match(css, /\.new-message-jump \{[\s\S]*?left: 50%;[\s\S]*?bottom: 10px;[\s\S]*?z-index: 7;[\s\S]*?width: 34px;[\s\S]*?height: 34px;[\s\S]*?background: rgba\(/);
  assert.doesNotMatch(css, /\.chat-pane > :not\([^\n]+\) \{/);
});

test("all file previews keep download immediately left of close above the safe area", () => {
  assert.match(mediaPreviewModal, /class="preview-control preview-close"[\s\S]*?aria-label="关闭预览"[\s\S]*?<X/);
  assert.match(mediaPreviewModal, /class="preview-control preview-download"[\s\S]*?aria-label="下载"[\s\S]*?<Download/);
  assert.doesNotMatch(mediaPreviewModal, /class="image-preview-download"/);
  assert.match(css, /\.preview-close \{[\s\S]*?top: calc\(var\(--safe-top\) \+ 12px\);/);
  assert.match(css, /\.preview-control \{[\s\S]*?right: calc\(var\(--safe-right\) \+ 14px\);/);
  assert.match(css, /\.preview-download \{[\s\S]*?top: calc\(var\(--safe-top\) \+ 12px\);[\s\S]*?right: calc\(var\(--safe-right\) \+ 66px\);/);
});

test("audio attachments render their waveform player immediately without a collapsed state", () => {
  assert.match(messageRow, /<template v-else-if="isAudioMessage\(message\)">[\s\S]*?<InlineAudioPlayer/);
  assert.match(messageRow, /<VoiceTranscript v-if="isVoiceMessage\(message\)" :message="message" :src="fileUrl\(message\)" @play="emit\('voice-play', message\)" \/>/);
  assert.match(app, /<MessageRow[\s\S]*?variant="timeline"/);
  assert.match(inlineAudioPlayer, /class="inline-audio-player"[\s\S]*?<ResponsiveAudioWaveform/);
  assert.match(inlineAudioPlayer, /@seek="seek"/);
  assert.doesNotMatch(app, /isInlineAudioPlayerExpanded|expandInlineAudioPlayer|collapseInlineAudioPlayer|expandedAudioMessageIds/);
  assert.doesNotMatch(app, /audio-file-card/);
  assert.doesNotMatch(mediaPreviewModal, /class="media-preview-audio"/);
  assert.match(css, /\.inline-audio-player \{[\s\S]*?--audio-accent: #ff5500;[\s\S]*?width: min\(410px, 66vw\);/);
  assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.inline-audio-player \{[\s\S]*?width: min\(330px, calc\(100vw - 106px\)\);/);
});

test("voice/audio per-tick playback state is contained in the InlineAudioPlayer leaf", () => {
  assert.doesNotMatch(app, /voiceProgress|setVoiceProgress|playingVoiceId|toggleVoicePlayback/);
  assert.match(inlineAudioPlayer, /getSharedMessageAudioPlayback/);
  assert.match(inlineAudioPlayer, /playbackController\.subscribe/);
  assert.doesNotMatch(inlineAudioPlayer, /stopPlayback\(\)/);
  assert.match(app, /stopAllMessageAudioPlayback\(\)/);
});

test("story interaction avatars reuse the chat avatar crop instead of intrinsic image sizing", () => {
  assert.match(storyInteractions, /class="avatar story-person-avatar"/);
  assert.match(storyInteractions, /class="avatar story-comment-avatar"/);
  assert.doesNotMatch(storiesCss, /\.story-person-avatar img|\.story-comment-avatar img/);
});

test("pending upload icons stay still while the progress bar communicates activity", () => {
  assert.doesNotMatch(css, /\.upload-card:not\(\.failed\) \.upload-card-icon svg[\s\S]*?animation:/);
  assert.match(css, /\.voice-upload-bar span \{[\s\S]*?transition: width/);
});

test("audio attachment headers omit the redundant decorative audio icon", () => {
  assert.doesNotMatch(app, /class="inline-audio-art"/);
  assert.match(css, /\.inline-audio-head \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.doesNotMatch(css, /\.inline-audio-art/);
});

test("inline audio waveform uses a responsive physical-pixel canvas and never escapes the bubble", () => {
  const waveformCss = css.match(/\.inline-audio-waveform \{([^}]*)\}/)?.[1] || "";
  assert.match(css, /\.inline-audio-player \{[\s\S]*?box-sizing: border-box;[\s\S]*?max-width: 100%;[\s\S]*?min-width: 0;/);
  assert.match(inlineAudioPlayer, /import ResponsiveAudioWaveform from "\.\/ResponsiveAudioWaveform\.vue"/);
  assert.match(waveformCss, /width: 100%;[\s\S]*?overflow: hidden;/);
  assert.doesNotMatch(waveformCss, /justify-content: space-between/);
});

test("voice cards keep metadata inset and transcripts follow the adjustable message font", () => {
  const voiceCardCss = css.match(/\.voice-card \{([^}]*)\}/)?.[1] || "";
  const transcriptCss = css.match(/\.voice-transcript-bubble \{([^}]*)\}/)?.[1] || "";
  assert.match(voiceCardCss, /box-sizing: border-box;/);
  assert.match(voiceCardCss, /padding:[^;]*9px[^;]*;/);
  assert.match(css, /grid-template-columns: 30px minmax\(48px, 1fr\) auto;/);
  assert.match(transcriptCss, /font-size: var\(--message-content-font-size\);/);
  assert.doesNotMatch(transcriptCss, /font-size: 13px;/);
});

test("audio messages with a score render an attached full-height clickable score preview", () => {
  assert.match(app, /'audio-score-cluster': isAudioMessage\(row\.message\)/);
  assert.match(app, /v-if="musicScorePreviewPage\(row\.message\)"[\s\S]*?class="music-score-inline-preview"/);
  assert.match(app, /openMusicScorePreview\(musicScorePreviewPage\(row\.message\)!, row\.message\.id\)/);
  assert.match(css, /\.audio-score-cluster \{[\s\S]*?display: flex;[\s\S]*?align-items: stretch;/);
  assert.match(css, /\.music-score-inline-preview \{[\s\S]*?align-self: stretch;/);
  assert.doesNotMatch(css, /\.music-score-inline-preview::after/);
  assert.doesNotMatch(css, /\.music-score-inline-preview:(?:hover|active) \{[\s\S]*?transform:/);
});

test("download confirmation uses a direct confirmation question", () => {
  assert.match(app, /<span>确定下载？<\/span>/);
  assert.doesNotMatch(app, /无法预览，下载？/);
});

test("direct chats present the peer in pairs and offer seven AI names for groups", () => {
  assert.match(server, /channel\._count\.members === 2[\s\S]*?member\.account\.id !== viewer\.accountId/);
  assert.equal([...server.matchAll(/name: isBibleStudyRoom\(channel\.directKey\) \? BIBLE_STUDY_ROOM : directPeer\?\.displayName \|\| channel\.name/g)].length, 2);
  assert.match(server, /`\/avatars\/\$\{directPeer\.avatarPath\}`/);
  assert.match(server, /"\/api\/channels\/:id\/name-suggestions"[\s\S]*?generateDirectChatNameSuggestions/);
  assert.match(server, /ensureDirectGroupDefaultName\(channelId\)[\s\S]*?emitChannelMembersChanged/);
  assert.match(app, /channelNameSuggestions[\s\S]*?requestDirectChatNameSuggestions/);
  assert.match(channelEditorDialog, /class="direct-name-option"[\s\S]*?\{\{ suggestion \}\}/);
  assert.match(channelEditorDialog, /双人私聊的名称和图标会自动跟随对方的昵称与头像/);
});

test("private locks and online dots sit above unclipped avatar artwork", () => {
  assert.match(app, /class="private-channel-badge"[\s\S]*?<LockKeyhole/);
  assert.doesNotMatch(app, /class="private-channel-badge">私</);
  assert.match(css, /\.channel-icon \{[\s\S]*?overflow: visible;/);
  assert.match(css, /\.private-channel-badge \{[\s\S]*?z-index: 2;[\s\S]*?right: -4px;[\s\S]*?bottom: -4px;/);
  assert.match(css, /\.presence-avatar \{[\s\S]*?overflow: visible;/);
  assert.match(css, /\.presence-avatar > img \{[\s\S]*?border-radius: inherit;/);
  assert.match(css, /\.online-dot \{[\s\S]*?right: -3px;[\s\S]*?bottom: -3px;/);
});

test("chat channel rows show a capped unread badge pinned to the channel icon", () => {
  assert.match(app, /v-if="channel\.kind !== 'music' && unreadCountFor\(channel\.id\) > 0" class="channel-unread-badge"/);
  assert.match(app, /class="channel-unread-badge">\{\{ formatUnreadCount\(unreadCountFor\(channel\.id\)\) \}\}<\/span>/);
  assert.match(app, /function unreadCountFor\(channelId: number\) \{\s*return store\.unreadCounts\[channelId\] \?\? 0;/);
  assert.match(css, /\.channel-icon \{[\s\S]*?position: relative;/);
  assert.match(css, /\.channel-unread-badge \{[\s\S]*?position: absolute;[\s\S]*?top: -5px;[\s\S]*?right: -5px;[\s\S]*?border: 2px solid var\(--panel\);[\s\S]*?border-radius: 999px;[\s\S]*?background: #f04438;/);
});

test("the mobile channel trigger replaces its chevron with all other-channel unread messages", () => {
  assert.match(app, /const otherChannelUnreadCount = computed\(\(\) => store\.channels\.reduce[\s\S]*?channel\.id === store\.currentChannelId \|\| channel\.kind === "music"[\s\S]*?unreadCountFor\(channel\.id\)/);
  assert.match(chatHeader, /class="icon-btn mobile-only channel-mobile-trigger"[\s\S]*?v-if="otherChannelUnreadCount > 0" class="channel-mobile-unread"[\s\S]*?formatUnreadCount\(otherChannelUnreadCount\)[\s\S]*?<ChevronLeft v-else/);
  assert.match(css, /\.channel-mobile-unread \{[\s\S]*?border-radius: 999px;[\s\S]*?color: #fff;[\s\S]*?background: #f04438;/);
});

test("unread badges increment from socket messages and clear when the channel opens", () => {
  assert.match(store, /socket\.on\("message:new"[\s\S]*?this\.noteUnreadMessage\(message\)/);
  assert.match(store, /if \(!prayerOnly && !graceOnly\) this\.markChannelRead\(channelId\)/);
  assert.match(store, /void this\.seedUnreadCounts\(\)/);
  assert.match(server, /prisma\.message\.groupBy\(\{[\s\S]*?by: \["channelId"\][\s\S]*?_max: \{ id: true \}/);
  assert.match(server, /lastMessageId: lastMessageIds\.get\(channel\.id\) \?\? null/);
});

test("like and favorite alerts use the shared message notice bar instead of the header", () => {
  assert.match(app, /likeNotificationToTopNotice\(/);
  assert.match(app, /favoriteNotificationToTopNotice\(/);
  assert.match(app, /\.\.\.mentionNoticeItems\.value, \.\.\.likeNoticeItems\.value, \.\.\.favoriteNoticeItems\.value/);
  assert.match(app, /activeMessageNotice\.kind === 'like'[\s\S]*?<ThumbsUp/);
  assert.match(app, /<Heart v-else/);
  assert.doesNotMatch(app, /activeTopNotice|关闭点赞提醒/);
  assert.doesNotMatch(app, /class="like-notification-stack"/);
});

test("shine scans one vertical highlight fully across message text before restarting", () => {
  assert.match(css, /\.message-effect-shine \.message-text \{[\s\S]*?linear-gradient\(90deg,[\s\S]*?#6a6a6a 45%,[\s\S]*?#ffffff 50%,[\s\S]*?#6a6a6a 55%,[\s\S]*?background-size: 300% 100%;[\s\S]*?background-repeat: no-repeat;[\s\S]*?animation: messageShine 3\.6s linear infinite;/);
  assert.match(css, /@keyframes messageShine \{[\s\S]*?0% \{[\s\S]*?background-position: 100% 0;[\s\S]*?100% \{[\s\S]*?background-position: 0 0;/);
});

test("fly effects fully leave both sides of the viewport before looping", () => {
  assert.match(css, /@keyframes messageFly \{[\s\S]*?translateX\(-100vw\)[\s\S]*?translateX\(100vw\)/);
  assert.match(css, /@keyframes messageFlyReverse \{[\s\S]*?translateX\(100vw\)[\s\S]*?translateX\(-100vw\)/);
  assert.doesNotMatch(css, /@keyframes messageFly[\s\S]*?72vw/);
});

test("favorites stays fixed above the profile while only channels scroll", () => {
  const channelListEnd = app.indexOf('</div>\n      <button class="channel-row favorites-entry"');
  const profileStart = app.indexOf('<footer class="profile-row">');

  assert.ok(channelListEnd >= 0, "favorites entry should follow the channel list");
  assert.ok(profileStart > channelListEnd, "favorites entry should stay above the profile controls");
  assert.match(css, /\.channel-list \{[\s\S]*?flex: 1 1 auto;[\s\S]*?overflow-y: auto;/);
  assert.match(css, /\.favorites-entry \{[\s\S]*?z-index: 6;[\s\S]*?flex: 0 0 auto;/);
  assert.match(css, /\.profile-row \{[\s\S]*?z-index: 7;[\s\S]*?flex: 0 0 auto;/);
});

test("favorites render in the main chat surface and support context jumps", () => {
  assert.match(app, /v-if="showFavorites" class="messages-viewport favorites-viewport"/);
  assert.match(app, /class="favorites-main-list"[\s\S]*?beginFavoriteLongPress\(favorite, \$event\)/);
  assert.match(app, /:class="\{ 'favorite-image-card': favorite\.message\.type === 'image' \}"/);
  assert.doesNotMatch(app, /长按任意卡片查看原消息上下文/);
  assert.match(app, /class="mini-btn secondary"[\s\S]*?openFavoriteMessage\(favorite\)[\s\S]*?查看上下文/);
  assert.match(app, /<ComposerBar\s+v-if="!showingFavoriteSurface && !isMusicChannel"/);
  assert.match(composerBar, /<footer class="composer">/);
  assert.match(app, /<MusicManager[\s\S]*?embedded[\s\S]*?:tracks="musicTracks"[\s\S]*?@refresh-tracks="loadMusicTracks"/);
  assert.match(css, /\.favorites-main-list \{[\s\S]*?width: min\(620px, 100%\);/);
  assert.match(css, /\.favorite-image-card \{[\s\S]*?width: fit-content;[\s\S]*?justify-self: start;/);
  assert.match(css, /\.favorite-image-card \.favorite-message-content \{[\s\S]*?background: transparent;/);
  assert.match(app, /class="favorite-message-content"[\s\S]*?<MessageRow[\s\S]*?variant="favorite"/);
  assert.match(messageRow, /message\.type === 'music_playlist'[\s\S]*?music-playlist-message-card[\s\S]*?emit\('open-shared-playlist', message\)/);
  assert.match(app, /async function removeFavorite[\s\S]*?window\.confirm\("取消收藏这条消息？"\)/);
});

test("Bible favorites share one source and render each passage body exactly once", () => {
  const surfaceStart = app.indexOf('v-else-if="showBibleFavorites"');
  const surfaceEnd = app.indexOf('<div\n        v-else', surfaceStart);
  const surface = app.slice(surfaceStart, surfaceEnd);
  assert.match(app, />经文收藏<\/b>/);
  assert.match(app, /:favorites="bibleFavorites"[\s\S]*?:update-favorites="updateBibleFavorites"/);
  assert.match(surface, /bibleFavoritePassages[\s\S]*?formatBibleFavoriteBody\(passage\.lookup\)/);
  assert.doesNotMatch(surface, /toggleBibleReference/);
  assert.match(app, /async function removeBibleFavoritePassage[\s\S]*?window\.confirm/);
  assert.match(bibleReaderPane, /BIBLE_FAVORITE_COLOR_PRESETS/);
  assert.match(bibleReaderPane, /class="bible-favorite-color-picker"[\s\S]*?收藏标线颜色/);
  assert.match(bibleReaderPane, /updateSelectedFavorites[\s\S]*?if \(remove\) \{[\s\S]*?clearVerseSelection\(\);[\s\S]*?targetVerse\.value = null;[\s\S]*?linkedTargetVerseKeys\.value = new Set\(\)/);
  assert.match(bibleHomePane, /removeBibleFavoritePassage[\s\S]*?window\.confirm/);
});

test("avatar and channel images are pinned to their square masks without clipping presence badges", () => {
  assert.match(css, /\.channel-icon img \{[\s\S]*?position: absolute;[\s\S]*?inset: 0;[\s\S]*?width: 100%;[\s\S]*?height: 100%;/);
  assert.match(css, /\.avatar img \{[\s\S]*?position: absolute;[\s\S]*?inset: 0;[\s\S]*?width: 100%;[\s\S]*?height: 100%;/);
  assert.match(css, /\.presence-avatar \{[\s\S]*?overflow: visible;/);
});

test("fullscreen reading panels keep mounted chat and study drafts while hiding their visuals", () => {
  assert.match(app, /<aside v-if="!chatWorkspaceHidden" class="channel-pane"/);
  assert.match(app, /<section v-if="!chatWorkspaceHidden \|\| readingLayoutActive" v-show="!chatWorkspaceHidden" ref="chatPane" class="chat-pane"/);
  assert.match(app, /<aside v-if="!chatWorkspaceHidden" class="member-pane"/);
});

test("explicit context jumps win over saved read-position restoration", () => {
  assert.match(app, /pendingMessageJumpId = messageId;[\s\S]*?pendingReadPositionRestore\.value = false;[\s\S]*?switchVisibleChannel\(channelId\)/);
  assert.match(app, /if \(pendingMessageJumpId !== null\) \{[\s\S]*?pendingReadPositionRestore\.value = false;[\s\S]*?return;/);
  assert.match(app, /const contextOffset = Math\.min\(120,[\s\S]*?root\.scrollTo\(\{ top: Math\.max\(0, targetTop\), behavior: "auto" \}\)/);
  assert.match(app, /activeReadAnchor = \{[\s\S]*?messageId: id,[\s\S]*?offset: contextOffset,[\s\S]*?reconcileReadPositionAfterLayout\(\)/);
});

test("opening the music player starts or resumes playback without pausing an active song", () => {
  const openPlayer = app.match(/function openMusicPlayer\([^)]*\) \{([\s\S]*?)\n\}/)?.[1] || "";

  assert.doesNotMatch(openPlayer, /pauseMusic\(/);
  assert.match(openPlayer, /musicPlayer\.controls\.playHymns\(\);/);
  assert.match(musicPlayer, /function playHymns\(\) \{\s*if \(!currentNarration\.value\) \{\s*if \(!playing\.value\) void play\(\);\s*return;/);
});

test("the mini panel floats centered over a plain dim backdrop instead of covering the header", () => {
  assert.match(chatHeader, /:open-music="openMusicPlayer"/);
  assert.match(listenControl, /@click="select\(props\.openMusic\)"/);
  assert.match(chatHeader, /v-model:expanded="musicPlayerExpanded"/);
  assert.match(listenControl, /<MusicMiniPanel[\s\S]*?v-if="expanded"/);
  assert.match(musicMiniPanel, /<Teleport to="body">/);
  assert.match(musicMiniPanel, /class="music-mini-backdrop"[\s\S]*?@click="emit\('close'\)"/);
  assert.match(css, /\.music-mini-backdrop \{[\s\S]*?position: fixed;[\s\S]*?inset: 0;/);
  assert.doesNotMatch(css, /\.music-mini-backdrop \{[^}]*backdrop-filter/);
  assert.match(css, /\.music-mini-panel \{[\s\S]*?position: fixed;[\s\S]*?top: 50%;[\s\S]*?left: 50%;[\s\S]*?transform: translate\(-50%, -50%\);/);
  assert.match(css, /\.music-mini-panel \{[\s\S]*?width: min\(480px, calc\(100vw - 24px\)\);/);
  assert.doesNotMatch(css, /\.music-mini-panel \{[^}]*backdrop-filter/);
  assert.match(css, /\.music-mini-panel \{[\s\S]*?background: linear-gradient\(165deg, #ffe9f4/);
  assert.doesNotMatch(app, /music-player-bar|musicPlayerAnchorStyle/);
  assert.doesNotMatch(css, /\.music-player-bar \{/);
});

test("the mini panel drops the header row and keeps only a floating close button", () => {
  assert.doesNotMatch(musicMiniPanel, /music-mini-panel-head/);
  assert.match(musicMiniPanel, /class="icon-btn music-mini-panel-close"[\s\S]*?aria-label="关闭播放器"/);
  assert.match(css, /\.music-mini-panel-close \{[\s\S]*?position: absolute;[\s\S]*?top: 8px;[\s\S]*?right: 8px;/);
});

test("the mini panel font size comes from the admin appearance setting", () => {
  assert.match(musicMiniPanel, /fontSize: number;/);
  assert.match(musicMiniPanel, /const panelStyle = computed\(\(\) => \(\{ fontSize: `\$\{props\.fontSize\}px` \}\)\)/);
  assert.match(musicMiniPanel, /:style="panelStyle"/);
  assert.match(chatHeader, /:font-size="musicPanelFontSize"/);
  assert.match(app, /const musicPanelFontSize = computed\(\(\) => cleanMusicPanelFontSize\(store\.appearance\.musicPanelFontSize\)\)/);
  assert.match(css, /\.music-mini-panel-mode \{[\s\S]*?font-size: 0\.85em;/);
  assert.match(css, /\.music-mini-panel-track \{[\s\S]*?font-size: 0\.9em;/);
});

test("the mini panel stacks title, transport, modes, favorites, queue and timer in order", () => {
  const anchors = [
    "music-mini-panel-title",
    "music-mini-panel-transport",
    "music-mini-panel-modes",
    "收藏的曲目</h4>",
    "{{ playbackSourceName }}",
    "定时停止"
  ];
  let cursor = -1;
  for (const anchor of anchors) {
    const index = musicMiniPanel.indexOf(anchor);
    assert.ok(index > cursor, `missing or out of order: ${anchor}`);
    cursor = index;
  }
  assert.match(musicMiniPanel, /class="icon-btn music-main-control"/);
});

test("each playback mode has its own button and the heart sits beside play in the transport", () => {
  assert.match(musicMiniPanel, /v-for="mode in modes"[\s\S]*?controls\.setPlaybackMode\(mode\)/);
  assert.match(musicMiniPanel, /const modes: MusicPlaybackModeDTO\[\] = \["playlist", "shuffle", "single"\]/);
  const mainControl = musicMiniPanel.indexOf("music-main-control");
  const heart = musicMiniPanel.indexOf("music-mini-panel-heart");
  const next = musicMiniPanel.indexOf('aria-label="下一曲"');
  assert.ok(mainControl > -1 && heart > mainControl && next > heart, "heart must sit between play and next");
  assert.doesNotMatch(musicMiniPanel, /收藏这首歌/);
});

test("mode button labels scroll when they overflow the button", () => {
  assert.match(musicMiniPanel, /<OverflowMarquee :text="controls\.playbackModeLabel\(mode\)" \/>/);
  assert.match(css, /\.music-mini-panel-mode \{[\s\S]*?overflow: hidden;/);
  assert.match(css, /\.music-mini-panel-mode \.overflow-marquee \{[\s\S]*?flex: 1 1 auto;/);
});

test("the queue section shows all tracks of the current source in playlist order", () => {
  assert.match(musicMiniPanel, /const queue = computed\(\(\) => playableTracks\.value\)/);
  assert.match(musicMiniPanel, /v-for="track in queue"/);
  assert.match(musicMiniPanel, /\{\{ playbackSourceName \}\}/);
  assert.match(musicMiniPanel, /class="music-source-switch"[\s\S]*?>切换歌单<\/button>/);
  assert.match(musicMiniPanel, /class="music-source-picker"[\s\S]*?v-for="option in sourceOptions"/);
  assert.match(musicMiniPanel, /controls\.setPlaybackSource\(option\.kind, option\.playlistId\)/);
  assert.match(musicMiniPanel, /name: "聊天室曲库"/);
  assert.match(musicPlayer, /function setPlaybackSource\(kind: MusicPlaylistSourceKind, playlistId: number \| null = null\)/);
  assert.match(musicPlayer, /if \(playbackSourceKind\.value === "playlist"\) return playbackPlaylist\.value\?\.name \|\| "聊天室曲库"/);
});

test("the source name carries an expand button that opens the full music manager", () => {
  assert.match(musicMiniPanel, /"open-manager": \[\]/);
  assert.match(musicMiniPanel, /class="icon-btn music-mini-panel-expand"[\s\S]*?aria-label="打开歌单管理"[\s\S]*?@click="emit\('open-manager'\)"/);
  assert.match(chatHeader, /:open-manager="openMusicManagerFromMiniPanel"/);
  assert.match(listenControl, /@open-manager="openManager"/);
  assert.match(app, /function openMusicManagerFromMiniPanel\(\) \{[\s\S]*?openMusicManager\(\{ kind: "playlist", id: selectedMusicPlaylistId\.value \}\)/);
});

test("the sleep timer stops playback after custom minutes or track counts", () => {
  assert.match(app, /useMusicSleepTimer\(\{ currentTrackId: currentMusicTrackId, onStop: \(\) => pauseMusic\(true\) \}\)/);
  assert.match(musicMiniPanel, /sleepTimer\.controls\.startMinutes\(minutes\)/);
  assert.match(musicMiniPanel, /sleepTimer\.controls\.startTracks\(count\)/);
  assert.match(musicMiniPanel, /parsePositiveInt\(minutesInput\.value, 1, 720\)/);
  assert.match(musicMiniPanel, /parsePositiveInt\(tracksInput\.value, 1, 99\)/);
  assert.match(musicSleepTimer, /function fire\(\) \{[\s\S]*?options\.onStop\(\)/);
  assert.match(musicSleepTimer, /function startMinutes\(minutes: number\)[\s\S]*?fire\(\)/);
  assert.match(musicSleepTimer, /function startTracks\(count: number\)/);
  assert.match(css, /\.music-mini-panel-timer-form input \{[\s\S]*?width: 3\.6em;/);
  assert.match(musicMiniPanel, /定时停止<small class="music-mini-panel-timer-hint">点击右边按钮开始计时<\/small>/);
});

test("an active sleep timer shows live seconds or remaining tracks with song progress", () => {
  assert.match(musicSleepTimer, /`\$\{minutes\} 分 \$\{seconds\} 秒后停止`/);
  assert.match(musicSleepTimer, /`\$\{seconds\} 秒后停止`/);
  assert.match(musicMiniPanel, /本首已播 \{\{ currentSongProgress \}\}%/);
  assert.match(musicMiniPanel, /controls\.currentPlaybackDurationMs\(\)/);
  assert.match(musicPlayer, /function currentPlaybackDurationMs\(\)[\s\S]*?audio\.duration/);
});

test("mobile drawers and the music manager head respect the top safe area", () => {
  assert.match(css, /\.member-pane \{[\s\S]*?padding-top: var\(--safe-top\);/);
  assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*?\.music-manager-head \{[\s\S]*?padding-top: calc\(8px \+ var\(--safe-top\)\);/);
});

test("voice record strip hides once a preview is ready", () => {
  assert.match(composerBar, /<div v-if="!audioPreviewUrl" class="record-strip"/);
  assert.match(composerBar, /v-if="recordingNotice" class="voice-recording-notice" role="alert"/);
});

test("mobile composer edge buttons stay square and align with the one-line input", () => {
  const edgeButtonRules = [...css.matchAll(/\.composer-main \.composer-edge-btn \{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(
    edgeButtonRules.some((rule) => /width: 32px;/.test(rule) && /height: 32px;/.test(rule) && /flex(?:-basis)?: (?:0 0 )?32px;/.test(rule)),
    "the mobile voice and trailing composer buttons should use a compact centered 32px square"
  );
});

test("the music manager opens from the mini panel expand button as a separate overlay", () => {
  assert.doesNotMatch(musicMiniPanel, /<MusicManager/);
  assert.match(musicMiniPanel, /class="icon-btn music-mini-panel-expand"/);
  assert.match(app, /<MusicManager\s+v-if="musicManagerOpen"/);
});

test("music favorites persist per account and can constrain the playback queue", () => {
  assert.match(musicMiniPanel, /music-mini-panel-heart[\s\S]*?emit\('toggle-favorite', currentTrack\)/);
  assert.match(chatHeader, /:toggle-favorite="toggleCurrentMusicFavorite"/);
  assert.match(listenControl, /@toggle-favorite="toggleFavorite"/);
  assert.match(musicPlayer, /const playableTracks = computed[\s\S]*?playbackSourceKind\.value === "favorites"[\s\S]*?options\.favoriteTracks\.value/);
  assert.match(server, /app\.put\("\/api\/music\/tracks\/:id\/favorite"[\s\S]*?prisma\.musicFavorite\.upsert/);
});

test("the mini panel omits the changing listener marquee", () => {
  assert.doesNotMatch(musicMiniPanel, /currentMusicListenerStatus|music-player-listener-marquee/);
  assert.doesNotMatch(musicMiniPanel, /正在播放/);
  assert.match(musicMiniPanel, /<small v-else-if="!playing && currentTrack" class="music-mini-panel-status">已暂停<\/small>/);
  assert.match(musicMiniPanel, /class="narration-book-info">[\s\S]*?<small v-else-if="!playing" class="music-mini-panel-status">已暂停<\/small>/);
});

test("long music titles scroll inside the mini panel", () => {
  assert.match(musicMiniPanel, /class="music-title-track" :class="\{ scrolling: titleScrolling \}"/);
  assert.match(musicMiniPanel, /v-if="titleScrolling" aria-hidden="true"/);
  assert.match(musicMiniPanel, /const titleScrolling = computed\(\(\) => Array\.from\(title\.value\)\.length > 14\)/);
  assert.match(css, /\.music-title-track\.scrolling \{[\s\S]*?animation: musicTitleMarquee/);
});

test("manual music pause fades out within one second", () => {
  assert.match(musicPlayer, /const MUSIC_FADE_OUT_MS = 900;/);
  assert.match(musicPlayer, /function pause\(immediate = false\)[\s\S]*?musicFadeVolume[\s\S]*?targetAudio\.pause\(\)/);
  assert.match(musicPlayer, /async function play\(playOptions\?: \{ fadeIn\?: boolean; recovering\?: boolean \}\)[\s\S]*?clearFade\(\);[\s\S]*?targetAudio\.volume = playOptions\?\.fadeIn && runtime\.documentVisible\(\) \? 0 : 1;/);
});

test("the listening and gathering menus stay before stories and chat tools", () => {
  const headerStart = chatHeader.indexOf('<header class="chat-head"');
  const headerEnd = chatHeader.indexOf("</header>", headerStart);
  const header = chatHeader.slice(headerStart, headerEnd);
  assert.ok(header.indexOf('bible-header-trigger') < header.indexOf('<ListenControl'));
  assert.ok(header.indexOf('<ListenControl') < header.indexOf('<GatherControl'));
  assert.ok(header.indexOf('<GatherControl') < header.indexOf('class="icon-btn story-header-trigger"'));
  const menu = listenControl.slice(listenControl.indexOf('<AppMenu v-if="menuOpen"'), listenControl.indexOf('</AppMenu>'));
  const entries = ['aria-label="播放器"', '<span>赞美诗</span>', '<span>歌谱</span>', '<span>良友电台</span>'];
  let previous = -1;
  for (const entry of entries) {
    const position = menu.indexOf(entry);
    assert.ok(position > previous, `missing or out of order: ${entry}`);
    previous = position;
  }
  assert.ok(header.indexOf('class="icon-btn story-header-trigger"') < header.indexOf('class="chat-tools-control"'));
  assert.match(header, /class="icon-btn story-header-trigger"[\s\S]*?aria-label="我们的故事，长按查看我的故事"[\s\S]*?@pointerdown\.stop="beginStoryHold"[\s\S]*?<Sparkles :size="20"/);
  assert.match(app, /canOpenOwnStory: !!store\.account && !store\.account\.isGuest,[\s\S]*?storyAttention:[\s\S]*?openOwnStory,[\s\S]*?openSharedStories/);

  assert.doesNotMatch(header, /aria-label="打开或关闭歌谱"/);
  assert.match(chatHeader, /<ListenControl[\s\S]*?:current-score-available="musicScoreTriggerVisible \|\| musicScoreOpen"/);
  assert.match(listenControl, /<MusicScoreControl[\s\S]*?:current-score-available="currentScoreAvailable"/);
  assert.match(css, /\.music-score-trigger\.page-turning \.[\w-]+ \{[\s\S]*?animation: musicScoreBreathe/);
  assert.match(css, /@keyframes musicScoreBreathe \{[\s\S]*?scale\(0\.92\)[\s\S]*?scale\(1\.12\)[\s\S]*?color:/);
  assert.match(css, /\.music-score-trigger \{[\s\S]*?background: transparent;[\s\S]*?box-shadow: none;/);
  assert.doesNotMatch(css, /musicScorePageTurn/);
});

test("the three-dot chat menu consolidates font, members, message selection, and system settings", () => {
  const headerStart = chatHeader.indexOf('<header class="chat-head"');
  const headerEnd = chatHeader.indexOf("</header>", headerStart);
  const header = chatHeader.slice(headerStart, headerEnd);
  assert.match(header, /class="chat-tools-control" data-chat-tools-menu[\s\S]*?aria-label="更多管理功能"[\s\S]*?<Ellipsis/);
  assert.match(header, /<AppMenu[^>]*class="chat-tools-menu"[^>]*label="聊天管理功能"[\s\S]*?class="chat-tools-font-row"[\s\S]*?字号调节[\s\S]*?adjustMessageFontSize\(-1\)[\s\S]*?\{\{ messageFontSize \}\}[\s\S]*?adjustMessageFontSize\(1\)/);
  assert.match(header, /<AppMenuItem[^>]*toggleCurrentMemberPane[\s\S]*?成员列表/);
  assert.match(header, /<AppMenuItem :active="messageSelectionMode"[^>]*toggleMessageSelectionMode[\s\S]*?消息多选/);
  assert.match(header, /v-if="isAdmin"[\s\S]*?loadAdmin[\s\S]*?系统设置/);
  assert.doesNotMatch(header, /class="message-font-control"/);
  assert.match(app, /if \(showChatToolsMenu\.value && !target\.closest\("\[data-chat-tools-menu\]"\)\) \{\s*showChatToolsMenu\.value = false;/);
  assert.match(css, /\.chat-tools-menu \{[\s\S]*?position: absolute;[\s\S]*?right: 0;[\s\S]*?z-index: 44;/);
  assert.match(appMenu, /class="app-menu" role="menu"/);
  assert.match(appMenuItem, /role="menuitem"[\s\S]*?\.app-menu-item:hover,[\s\S]*?background: var\(--accent\)/);
});

test("pinned content and live activity share one ordered notice stack", () => {
  const headerStart = chatHeader.indexOf('<header class="chat-head"');
  const headerEnd = chatHeader.indexOf("</header>", headerStart);
  const header = chatHeader.slice(headerStart, headerEnd);
  const afterHeader = chatHeader.slice(headerEnd);

  assert.doesNotMatch(header, /activeTopNotice|chat-status-like/);
  assert.doesNotMatch(afterHeader, /class="top-notice-shell"/);
  assert.match(afterHeader, /class="chat-notice-stack"[\s\S]*?class="pinned-ticker-row"[\s\S]*?pinnedText[\s\S]*?pinnedTickerBody[\s\S]*?class="chat-activity-ticker"[\s\S]*?<ActivityTicker :items="activityStatusItems"/);
  const noticeStart = afterHeader.indexOf('class="chat-notice-stack"');
  const noticeEnd = afterHeader.indexOf("</section>", noticeStart);
  const notice = afterHeader.slice(noticeStart, noticeEnd);
  const tickerStart = notice.indexOf('class="chat-activity-ticker"');
  const ticker = notice.slice(tickerStart);
  assert.match(notice, /@click="openPinnedFromTicker"/);
  assert.match(app, /function openPinnedFromTicker\(\) \{\s*if \(!visiblePinned\.value\) return;\s*pinnedExpanded\.value = true;\s*\}/);
  assert.match(notice, /class="pinned-ticker-action pinned-ticker-edit"[\s\S]*?@click\.stop="openPinnedEditor"/);
  assert.doesNotMatch(notice, /pinned-image|block\.type === 'image'/);
  assert.doesNotMatch(ticker, /chat-activity-orbit/);
  assert.equal(ticker.match(/<ActivityTicker :items="activityStatusItems"/g)?.length, 1);
  assert.match(app, /activityTickerItems\([\s\S]*?bibleReaders\.value[\s\S]*?musicListeners\.value[\s\S]*?Object\.values\(store\.typing\)/);
  assert.match(app, /function handleActivitySocketConnect\(\)[\s\S]*?publishPresenceActivities\(\)[\s\S]*?setTimeout\([\s\S]*?publishPresenceActivities\(\)[\s\S]*?700/);
  assert.match(server, /socket\.on\("bible:reading"[\s\S]*?broadcastBibleReaders\(\)/);
  assert.match(server, /bibleReaderCleanupTimer[\s\S]*?45_000/);
  assert.match(css, /\.chat-notice-stack \{[\s\S]*?grid-row: 4;[\s\S]*?backdrop-filter: blur\(14px\) saturate\(135%\);/);
  const noticeStackRule = css.match(/\.chat-notice-stack \{([^}]*)\}/)?.[1] ?? "";
  assert.match(noticeStackRule, /position: absolute;/, "the notice stack overlays the timeline instead of compressing it");
  assert.match(noticeStackRule, /grid-column: 1 \/ -1;/);
  assert.match(css, /\.chat-notice-stack:not\(\.has-pinned\) \{\s*pointer-events: none;/);
  assert.match(css, /\.chat-notice-stack\.has-pinned\.has-activity ~ \.message-notice-bar \{\s*--notice-stack-clearance: 59px;/);
  assert.match(css, /\.message-notice-bar\.below-music-lyrics \{\s*margin-top: calc\(56px \+ var\(--notice-stack-clearance, 0px\)\);/);
  const activityTickerRule = css.match(/\.chat-activity-ticker \{([^}]*)\}/)?.[1] ?? "";
  assert.doesNotMatch(activityTickerRule, /position: absolute;/);
  assert.match(css, /@keyframes chatActivityTickerScroll \{\s*from \{ transform: translateX\(var\(--activity-ticker-start\)\);/, "ticker entries scroll in from the viewport's right edge");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.chat-activity-track \{\s*padding-left: 0;\s*animation: none;/);
  assert.match(css, /\.chat-activity-item \{[\s\S]*?background: linear-gradient/);
  assert.match(css, /\.chat-head \{[\s\S]*?height: calc\(56px \+ var\(--safe-top\)\);/);
  assert.match(css, /\.chat-status-text \{[\s\S]*?font-size: 11px;[\s\S]*?animation: chatStatusShimmer/);
  assert.match(header, /aria-label="请打开通知"[\s\S]*?notificationNudgeCharacters/);
  assert.match(css, /\.notification-nudge \{[\s\S]*?width: 22px;[\s\S]*?height: 22px;[\s\S]*?background: #facc15;[\s\S]*?font-size: 12px;[\s\S]*?animation: none;/);
  assert.match(app, /<em v-if="row\.message\.sender\.kind === 'virtual'">诶哎<\/em>/);
  assert.match(css, /\.sender-line em \{[\s\S]*?color: #38bdf8;[\s\S]*?text-shadow: none;/);
});

test("persistent message notices sit below every existing top surface and stay out of the composer", () => {
  const noticeStack = chatHeader.indexOf('class="chat-notice-stack"');
  const chatHeaderMount = app.indexOf("<ChatHeader");
  const lyricsHeader = app.indexOf("<MusicLyricsHeader", chatHeaderMount);
  const messageNotice = app.indexOf('class="message-notice-bar"', lyricsHeader);
  const messagesViewport = app.indexOf('class="messages-viewport"', messageNotice);

  assert.ok(noticeStack >= 0, "the pinned and activity stack should exist");
  assert.ok(chatHeaderMount >= 0, "the chat header hosting the notice stack should be mounted");
  assert.ok(lyricsHeader > chatHeaderMount, "karaoke lyrics should follow the chat header with pinned and activity notices");
  assert.ok(messageNotice > lyricsHeader, "message notices should follow karaoke lyrics");
  assert.ok(messagesViewport > messageNotice, "message notices should stay above the message timeline");
  assert.match(app, /const loadedMentionToasts = computed[\s\S]*?store\.messages[\s\S]*?isMentionAlertActive/);
  assert.match(app, /class="message-notice-bar"[\s\S]*?activeMessageNotice[\s\S]*?@click="openTopNotice\(activeMessageNotice\)"/);
  assert.match(app, /'below-music-lyrics': musicLyricsHeaderVisible/);
  assert.doesNotMatch(app, /composerMentionNameList|mentionNames: composerMentionNameList/);
  assert.doesNotMatch(app, /给你说话了，回应一下？/);
});

test("mention highlights glow and shake until the message or its notice is opened", () => {
  assert.match(app, /function handleBubbleClick\(message: MessageDTO[\s\S]*?acknowledgeMentionAlert\(message\)/);
  assert.match(app, /function openTopNotice\(notice: TopNotice\)[\s\S]*?jumpToMessageInChannel[\s\S]*?notice\.kind === "mention"[\s\S]*?acknowledgeMentionId/);
  assert.match(css, /\.message-row\.mention-alert \.bubble \{[\s\S]*?mentionBubbleGlow/);
  assert.match(css, /\.message-row\.mention-alert \.message-bubble-cluster \{[\s\S]*?mentionBubbleShake/);
});

test("version timeline notices open release details without being dismissed", () => {
  assert.match(app, /row\.kind === 'version'[\s\S]*?class="time-separator version-update-separator"[\s\S]*?@click="openVersionUpdateNotice"/);
  assert.match(app, /async function openVersionUpdateNotice\(\) \{\s*await openSettings\("release"\);\s*\}/);
  assert.doesNotMatch(app, /team-chat-last-noticed-version|versionUpdateNotice\.value/);
  assert.match(css, /\.version-update-separator \{[\s\S]*?display: block;[\s\S]*?text-align: center;/);
});

test("chat images correct EXIF dimensions, cache privately, and preload offscreen rows", () => {
  assert.match(app, /function handleMessageImageLoad[\s\S]*?image\.naturalWidth[\s\S]*?resolvedMessageImageDimensions/);
  assert.match(app, /function preloadMessageImages[\s\S]*?messageImagePreloadQueue\.push/);
  assert.match(server, /function applyFileValidation[\s\S]*?Cache-Control", "private, no-cache"/);
});

test("Bible workspace includes copyworks and notes beside catalog, search and favorites", () => {
  assert.match(bibleHomePane, /const homeSection = ref\(saved\?\.section \|\| props\.pane\.homeSection \|\| "catalog"\)/);
  assert.match(bibleHomePane, /aria-label="书房功能"[\s\S]*?>经卷目录<[\s\S]*?>经文检索<[\s\S]*?>经文收藏</);
  assert.match(bibleHomePane, /homeSection === 'copyworks'[\s\S]*?我的抄写/);
  assert.match(bibleHomePane, /homeSection === 'notes'[\s\S]*?我的笔记/);
  assert.match(bibleHomePane, /<NoteLibrary v-else-if="homeSection === 'notes'"/);
  // 进入时保留已恢复的窗格状态（直接回到上次阅读视图），退出时保存并同步账号级状态
  assert.match(bibleWorkspace, /\(open\) => \{[\s\S]*?void ensureCatalog\(\);[\s\S]*?persistWorkspaceState\(\);[\s\S]*?flushWorkspaceServerSync\(\)/);
  assert.match(bibleWorkspace, /function returnHome\(paneId = activePaneId\.value\) \{[\s\S]*?view: "home", backStack: \[\], homeSection: "catalog"/);
  assert.match(bibleHomePane, /v-if="homeSection === 'catalog' && catalog" class="bible-catalog"/);
  assert.match(bibleHomePane, /\.bible-home-tabs \{[^}]*grid-template-columns: repeat\(5, minmax\(max-content, 1fr\)\)[^}]*overflow-x: auto/);
  assert.match(bibleHomePane, /\.bible-home-tabs button \{[^}]*white-space: nowrap/);
  assert.doesNotMatch(bibleHomePane, /\.bible-(?:home|chapter-picker) \{[^}]*100vw/);
  assert.match(bibleHomePane, /groupBibleFavoritePassages\(props\.favorites\)/);
  assert.match(bibleHomePane, /v-for="passage in favoritePassages"[\s\S]*?passage\.lookup\.normalizedReference/);
  assert.match(bibleHomePane, /removeBibleFavoritePassage\(passage\)/);
  assert.doesNotMatch(bibleHomePane, /favoritesCollapsed|team-chat-bible-favorites-collapsed/);
});

test("Bible workspace keeps translation selectors in panes and moves font sizing into the preferences dialog", () => {
  assert.doesNotMatch(bibleWorkspace, /label="当前窗格译本"/);
  assert.doesNotMatch(bibleWorkspace, /窗格阅读<|小故事的书房<|<Sparkles/);
  assert.doesNotMatch(bibleWorkspace, /bible-font-trigger|bible-font-stepper|data-bible-font-menu/);
  assert.match(bibleWorkspace, /bibleFontSizeStorageKey|team-chat-bible-font-size/);
  assert.match(bibleWorkspace, /handleBibleFontSizeLive[\s\S]*?scheduleBibleFontSizeSave/);
  assert.match(biblePreferencesDialog, /applyFontSize\(size - 1\)[\s\S]*?applyFontSize\(size \+ 1\)/);
  assert.match(biblePreferencesDialog, /"font-size": \[size: number\]/);
  assert.match(biblePreferencesDialog, /aria-label="经文字号"/);
  assert.match(bibleReaderPane, /font-size: var\(--bible-font-size\)/);
});

test("music score view parts chat rows and reveals full-width pages with a translucent close control", () => {
  assert.match(app, /v-if="musicScoreStageVisible" class="music-score-stage"[\s\S]*?class="music-score-close"[\s\S]*?class="music-score-pages"/);
  assert.match(app, /score-exit-left[\s\S]*?score-exit-right/);
  assert.match(app, /'music-score-chat-cleared': musicScoreChatCleared/);
  assert.match(app, /musicScoreChatCleared\.value = true;[\s\S]*?setMusicScoreTimer\(MUSIC_SCORE_CHAT_DURATION_MS, \(\) => \{[\s\S]*?musicScoreStageVisible\.value = true;/);
  assert.match(app, /musicScoreStageClosing\.value = true;[\s\S]*?setMusicScoreTimer\(MUSIC_SCORE_STAGE_DURATION_MS, \(\) => \{[\s\S]*?musicScoreStageVisible\.value = false;[\s\S]*?musicScoreChatCleared\.value = false;/);
  assert.match(css, /\.music-score-stage \{[\s\S]*?animation: musicScoreStageIn 980ms cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  assert.match(css, /\.music-score-page img \{[\s\S]*?width: 100%;/);
  assert.match(css, /\.music-score-close \{[\s\S]*?background: rgba\(30, 30, 30, 0\.58\);[\s\S]*?backdrop-filter: blur/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.music-score-stage/);
  assert.match(app, /prepareMusicScoreExitSequence\(\);[\s\S]*?musicScoreChatCleared\.value = true;/);
  assert.match(css, /\.music-score-chat-cleared \.score-exit-left,[\s\S]*?transition-timing-function:[\s\S]*?cubic-bezier\(0\.55, 0, 1, 0\.45\)/);
});

test("PDF score pages render inline in the score view instead of a gray placeholder", () => {
  assert.match(app, /<PdfScoreInline v-if="isPdfScorePage\(page\)" :src="musicScorePageUrl\(page\)" \/>/);
  assert.doesNotMatch(app, /music-score-pdf-placeholder/);
  assert.doesNotMatch(css, /music-score-pdf-placeholder|\.music-score-page\.pdf/);
  assert.match(css, /\.pdf-score-inline-canvas \{[\s\S]*?width: 100%;[\s\S]*?display: block;/);
});

test("long pressing an empty part of the chat opens the available music score", () => {
  assert.match(app, /class="messages-scroll"[\s\S]*?@pointerdown\.passive="handleMessagesPointerDown"[\s\S]*?@pointermove\.passive="moveBlankScoreLongPress"/);
  assert.match(app, /function beginBlankScoreLongPress\(event: PointerEvent\)[\s\S]*?!musicScoreTriggerVisible\.value \|\| musicScoreOpen\.value[\s\S]*?openMusicScore\(\);/);
  assert.match(app, /target\.closest\("\.bubble,[\s\S]*?button,[\s\S]*?audio,[\s\S]*?video/);
  assert.match(app, /function moveBlankScoreLongPress\(event: PointerEvent\)[\s\S]*?distance > 10[\s\S]*?clearBlankScoreLongPress\(\)/);
});

test("score image preview fills the viewport width without black side bars", () => {
  assert.match(mediaPreviewModal, /'score-preview-modal': pinnedImage\?\.score/);
  assert.match(css, /\.media-preview-shell\.image\.score \{[\s\S]*?background: #fff;/);
  assert.match(css, /\.media-preview-shell\.score \.media-preview-image \{[\s\S]*?width: 100vw;[\s\S]*?max-width: none;/);
});

test("double-at song mentions render inline with independent playback controls", () => {
  assert.match(app, /musicMentionTokenAtCursor\(input\.value, composerCaret\.value\)/);
  assert.match(composerBar, /activeComposerSuggestionKind === 'music'[\s\S]*?chooseMusicMentionSuggestion\(track\)/);
  assert.match(app, /const mention = `@@\$\{track\.title\} `/);
  assert.match(messageRow, /class="message-text music-mention-text"[\s\S]*?class="music-mention-capsule"/);
  assert.match(app, /onToggleMentionedMusic: toggleMentionedMusic[\s\S]*?onStopMentionedMusic: stopMentionedMusic/);
  assert.match(messageRow, /emit\('toggle-mentioned-music', message\)[\s\S]*?emit\('stop-mentioned-music', message\)/);
  assert.match(app, /function stopMentionedMusic[\s\S]*?stopMusic\(\)/);
  assert.match(musicPlayer, /function stop\(\)[\s\S]*?audio\.currentTime = 0/);
  assert.match(messageRow, /v-if="!isMentionedMusicPlaying\(message\)"[\s\S]*?music-mention-capsule-play[\s\S]*?<template v-else>[\s\S]*?music-mention-capsule-stop[\s\S]*?music-mention-capsule-pause/);
  assert.match(css, /\.music-mention-text \.music-mention-title \{[\s\S]*?color: #ed741b;[\s\S]*?font-weight: 850;/);
  assert.match(css, /\.music-mention-capsule \{[\s\S]*?border-radius: 999px;[\s\S]*?radial-gradient[\s\S]*?box-shadow:/);
});

test("messages offer multi-channel forwarding from the long-press menu", () => {
  assert.match(app, /isForwardableMessage\(pendingMessageActions\)[^>]*[\s\S]*?openSingleForward[\s\S]*?转发/);
  assert.match(app, /startSelectionFromAction[\s\S]*?多选/);
  assert.match(app, /<AppModal :open="forwardPickerOpen" content-class="forward-message-modal"/);
  assert.match(app, /v-for="channel in forwardTargetChannels"/);
  assert.match(app, /"\/api\/messages\/forward"/);
  assert.match(css, /\.forward-channel-row\.selected \{/);
});

test("AppModal hosts the forward dialog and ConfirmDialog owns the channel confirmations with the modal-shell contract", () => {
  assert.match(app, /<AppModal :open="forwardPickerOpen" content-class="forward-message-modal" :busy="forwardBusy"/);
  assert.match(app, /<ConfirmDialog\s+:open="!!pendingLeaveChannel"[\s\S]*?title="退出频道"[\s\S]*?:busy="channelLeaveBusy"/);
  assert.match(app, /<ConfirmDialog\s+:open="!!pendingCloseChannel"[\s\S]*?title="关闭私聊"/);
  assert.match(confirmDialog, /<AppModal :open="open" :title="title" :busy="busy"/);
  assert.match(confirmDialog, /class="confirm-body"/);
  assert.match(confirmDialog, /class="confirm-actions"/);
  assert.match(confirmDialog, /class="form-error"/);
  assert.match(appModal, /class="modal-shell"/);
  assert.match(appModal, /role="dialog"/);
  assert.match(appModal, /aria-modal="true"/);
  assert.match(appModal, /class="modal-head"/);
  assert.match(appModal, /small-modal/);
  assert.match(appModal, /v-backdrop-click="requestClose"/);
  assert.match(appModal, /sharedModalStack\(\)\.register/);
  assert.match(modalStack, /event\.key === "Escape"/);
  assert.match(modalStack, /event\.isComposing/);
});

test("AppButton and AppField primitives back the demo dialog buttons and settings fields", () => {
  assert.match(appButton, /primary: "primary-btn"/);
  assert.match(appButton, /ghost: "mini-btn secondary"/);
  assert.match(appButton, /danger: "mini-btn danger-action"/);
  assert.match(appButton, /icon: "icon-btn"/);
  assert.match(appButton, /:disabled="disabled"/);
  assert.match(confirmDialog, /<AppButton variant="ghost" :disabled="busy"/);
  assert.match(confirmDialog, /<AppButton :variant="danger \? 'danger' : 'primary'" :disabled="busy"/);
  assert.match(app, /<AppButton variant="ghost" :disabled="forwardBusy" @click="closeForwardDialog">取消<\/AppButton>/);
  assert.match(app, /<AppButton variant="primary" :disabled="forwardBusy" @click="submitMessageForward">/);
  assert.match(appField, /class="app-field"/);
  assert.match(appField, /class="form-error" role="alert"/);
  assert.match(appField, /class="settings-note"/);
  assert.match(settingsPanel, /<AppField label="当前密码" input-id="account-current-password">/);
  assert.match(settingsPanel, /<AppField label="新密码" input-id="account-new-password">/);
});

test("AvatarImage and ChannelIcon primitives own avatar fallback and channel icon rendering", () => {
  assert.match(avatarImage, /@error="failed = true"/);
  assert.match(avatarImage, /<slot v-else \/>/);
  assert.match(avatarImage, /`\/avatars\/\$\{path\}`/);
  assert.match(channelIcon, /v-if="kind === 'music'" class="channel-icon-glyph"/);
  assert.match(channelIcon, /`\/backgrounds\/\$\{icon\}`/);
  assert.match(channelIcon, /\/images\/icon-192\.png/);
  assert.match(app, /<ChannelIcon :icon="channel\.icon" :kind="channel\.kind" \/>/);
  assert.doesNotMatch(app, /function avatarUrl\(/);
  assert.doesNotMatch(app, /function channelIconUrl\(/);
  assert.match(settingsPanel, /<AvatarImage :path="store\.account\?\.avatarPath">/);
  assert.match(settingsPanel, /<ChannelIcon :icon="channel\.icon" :kind="channel\.kind" \/>/);
  assert.match(adminPanel, /<ChannelIcon :icon="channel\.icon" :kind="channel\.kind" \/>/);
  assert.match(adminAccountsPage, /<AvatarImage :path="account\.avatarPath">/);
});

test("direct message channels can be closed from the channel editor", () => {
  assert.match(channelEditorDialog, /mode === 'edit' && channel\?\.directKey[\s\S]*?emit\('closeDirect', channel\)[\s\S]*?关闭私聊/);
  assert.match(app, /<ChannelEditorDialog\s+v-if="showChannelEditor"[\s\S]*?@close-direct="requestCloseChannel"/);
  assert.match(app, /<ConfirmDialog\s+:open="!!pendingCloseChannel"[\s\S]*?title="关闭私聊"/);
});

test("forwarded audio copies attached score pages and exposes them on the new message", () => {
  assert.match(server, /include: \{ musicScores: \{ orderBy: \{ id: "asc" \}, include: \{ pages: \{ orderBy: \{ pageIndex: "asc" \} \} \} \}, musicLyrics: true \}/);
  assert.match(server, /scores: source\.musicScores\.map[\s\S]*?fs\.promises\.copyFile\(page\.sourcePath, path\.join\(MUSIC_SCORE_DIR, page\.filePath\)\)/);
  assert.match(server, /musicScores: \{[\s\S]*?create: copy\.scores\.map/);
  assert.match(app, /return message\.scores\?\.\[0\]\?\.pages\[0\][\s\S]*?musicTracks\.value\.find/);
  assert.match(app, /const previewScoreTrack = computed[\s\S]*?store\.messages\.find\(\(message\) => message\.id === trackId\)/);
});

test("music scores preload through authenticated blobs for reliable Safari rendering", () => {
  assert.match(app, /async function preloadMusicScorePages/);
  assert.match(app, /fetch\(musicScoreRequestUrl\(page\), \{ headers: authHeaders\(\) \}\)/);
  assert.match(app, /\/api\/music\/scores\/\$\{page\.scoreId\}\/pages\/\$\{page\.id\}/);
  assert.match(app, /URL\.createObjectURL\(blob\)/);
  // Only the restored track's pages warm at startup; other tracks load on demand.
  assert.match(app, /preloadMusicScorePages\(restoredTrackId \? result\.tracks\.filter/);
  assert.match(app, /musicScoreCachedUrls\.value\[page\.id\]/);
  assert.match(server, /musicScoreReadStatus\(auth, score, canAccessChannel, isAudioFileName\)/);
  assert.match(musicScoreLibraryService, /canReadMusicScore\(score\.track\.channel\.kind, canAccess\)/);
});

test("SRT and LRC lyrics upload from the music manager and render over the header during playback", () => {
  assert.match(musicManager, /ref="trackLyricsInput" type="file" accept="\.lrc,\.srt"/);
  assert.match(musicManager, /xhrUpload\("PUT", `\/api\/music\/tracks\/\$\{track\.id\}\/lyrics`, form\)/);
  assert.match(lyricsHeader, /class="music-lyrics-header"[\s\S]*?music-lyrics-current-fill/);
  assert.match(app, /scheduleMusicLyricsHeaderResume[\s\S]*?5000/);
  assert.match(inlineAudioPlayer, /compactBytes\(message\.fileSize\)[\s\S]*?带歌词/);
  assert.match(server, /app\.put\("\/api\/music\/tracks\/:id\/lyrics"/);
  assert.match(server, /source\.musicLyrics[\s\S]*?musicLyrics: \{\s*create: \{\s*fileName: source\.musicLyrics\.fileName/);
});

test("Enhanced LRC uses segment timing for progressive karaoke color", () => {
  assert.match(app, /const MusicLyricsHeader = defineAsyncComponent\(\(\) => import\("\.\/components\/MusicLyricsHeader\.vue"\)\)/);
  assert.match(app, /<MusicLyricsHeader[\s\S]*?:get-current-time-ms="currentMusicPlaybackTimeMs"/);
  assert.doesNotMatch(app, /musicLyricsFrame|requestAnimationFrame\(tick\)|musicCurrentTimeMs/);
  assert.match(lyricsHeader, /window\.setTimeout\(runClock, MUSIC_LYRICS_TICK_MS\)/);
  assert.match(css, /\.music-lyrics-segment-fill \{[\s\S]*?transform-origin: left center;/);
  assert.doesNotMatch(css, /transition: clip-path/);
  assert.match(lyricsHeader, /class="music-lyrics-segment-fill" :style="cueFillStyle\(segment\)"[\s\S]*?class="music-lyrics-segment-fill-inner" :style="cueFillInnerStyle\(segment\)"/);
  assert.match(css, /\.music-lyrics-current-fill-inner,\n\.music-lyrics-segment-fill-inner \{[\s\S]*?transform-origin: left center;/);
  assert.match(server, /parseLyrics\(content, file\.filename\)/);
});

test("message effects pause outside the chat viewport and when the document is hidden", () => {
  assert.match(app, /new IntersectionObserver\(handleMessageEffectIntersections/);
  assert.match(app, /root: scroller\.value/);
  assert.match(app, /:data-message-effect="messageEffect\(row\.message\) \|\| null"/);
  assert.match(app, /const observationTarget = bubble\.closest<HTMLElement>\("\.message-row\[data-message-id\]"\)/);
  assert.match(app, /messageEffectObserver\.observe\(observationTarget\)/);
  assert.doesNotMatch(app, /messageEffectObserver\.observe\(bubble\)/);
  assert.match(app, /rootMargin: "0px"/);
  assert.doesNotMatch(app, /preloadMargin/);
  assert.match(app, /shouldRenderMessageEffect\(/);
  assert.match(app, /document\.addEventListener\("visibilitychange", handleDocumentVisibilityChange\)/);
  assert.match(app, /syncFlashEffectTimer\(\)/);
});

test("large message timelines render a measured virtual window", () => {
  assert.match(app, /const renderedTimelineRows = computed/);
  assert.match(app, /new ResizeObserver\(handleTimelineResize\)/);
  assert.match(app, /class="message-virtual-spacer message-virtual-spacer-top"/);
  assert.match(app, /v-for="\{ row, timelineIndex, key: timelineKey \} in renderedTimelineRows"/);
  assert.match(app, /class="message-virtual-spacer message-virtual-spacer-bottom"/);
  assert.doesNotMatch(app, /v-for="\(row, timelineIndex\) in timeline"/);
  assert.match(app, /overscanBefore: Math\.max\(VIRTUAL_TIMELINE_MIN_BACKWARD_OVERSCAN, timelineViewportHeight\.value \* VIRTUAL_TIMELINE_BACKWARD_VIEWPORTS\)/);
  assert.match(app, /overscanAfter: VIRTUAL_TIMELINE_FORWARD_OVERSCAN/);
});

test("image messages reserve their intrinsic aspect ratio before loading", () => {
  assert.match(messageRow, /:width="messageImageDimensions\(message\)\?\.width"/);
  assert.match(messageRow, /:height="messageImageDimensions\(message\)\?\.height"/);
  assert.match(app, /estimatedImageTimelineRowHeight\(row\.message, timelineViewportWidth\.value\)/);
});

test("media and link preview bubbles use compact aligned frames", () => {
  assert.match(app, /'link-preview-bubble': !!linkPreviewFor\(row\.message\)/);
  assert.match(css, /\.bubble\.media-bubble \{[\s\S]*?padding: 3px;/);
  assert.match(css, /\.media-bubble \.chat-image,[\s\S]*?\.media-bubble \.image-preview-button \{[\s\S]*?border-radius: 0;/);
  assert.match(css, /\.bubble\.link-preview-bubble \{[\s\S]*?width: 428px;[\s\S]*?max-width: 100%;[\s\S]*?padding: 4px;/);
  assert.match(css, /\.link-preview-bubble \.message-text \{[\s\S]*?overflow-wrap: anywhere;/);
});

test("URL-only messages collapse after two lines and expand before navigating", () => {
  assert.match(app, /anchors\[0\]\.classList\.add\("collapsible-message-url"\)/);
  assert.match(app, /function expandLongMessageUrl[\s\S]*?scrollHeight > link\.clientHeight[\s\S]*?event\.preventDefault\(\)[\s\S]*?classList\.add\("expanded"\)/);
  assert.match(app, /handleBubbleClick[\s\S]*?expandLongMessageUrl\(event\)/);
  assert.match(css, /\.collapsible-message-url:not\(\.expanded\) \{[\s\S]*?-webkit-line-clamp: 2;/);
});

test("music uploads accept multiple files and report hash-based reuse", () => {
  assert.match(musicManager, /ref="songInput" type="file" accept="\.mp3,\.m4a" multiple hidden @change="handleSongPicked"/);
  assert.match(musicManager, /result\.skipped/);
  assert.match(app, /result\.duplicate/);
  assert.match(app, /result\.skipped/);
});

test("karaoke clock sleeps across iOS page hiding and component exit", () => {
  assert.match(lyricsHeader, /window\.addEventListener\("pagehide", handlePageHide\)/);
  assert.match(lyricsHeader, /window\.addEventListener\("pageshow", handlePageShow\)/);
  assert.match(lyricsHeader, /onBeforeUnmount\([\s\S]*?clearClock\(\)/);
  assert.match(app, /if \(!documentVisible\.value\) \{[\s\S]*?clearMusicLyricsHeaderResumeTimer\(\)/);
});

test("karaoke lyrics stay above chat content and retain refined enter and leave motion", () => {
  assert.match(chatHeader, /<\/header>/);
  assert.match(app, /<ChatHeader[\s\S]*?<Transition name="music-lyrics-panel">[\s\S]*?<MusicLyricsHeader/);
  assert.doesNotMatch(lyricsHeader, /music-lyrics-track-title/);
  assert.match(css, /\.music-lyrics-header \{[\s\S]*?height: calc\(112px \+ var\(--safe-top\)\);[\s\S]*?border-radius: 0;/);
  assert.match(css, /\.chat-pane > \.music-lyrics-header \{[\s\S]*?z-index: 30;/);
  assert.doesNotMatch(css, /\.chat-pane > :not\(\.parallax-background\):not\(\.modal-shell\) \{[\s\S]*?z-index: 1;/);
  assert.doesNotMatch(css, /round 0 0 26px 26px/);
  assert.match(css, /\.music-lyrics-panel-enter-active[\s\S]*?musicLyricsReveal/);
  assert.match(css, /\.music-lyrics-panel-leave-active[\s\S]*?musicLyricsRetract/);
});

test("session entries land on the newest messages while channel switches restore position", () => {
  assert.doesNotMatch(app, /saveNewestReadPositionForAccount/);
  assert.doesNotMatch(app, /async function enterChatAtNewest/);
  assert.match(app, /onMounted\([\s\S]*?pendingReadPositionRestore\.value = true;[\s\S]*?await restoreSavedReadPosition\(\{ forceNewest: true \}\)/);
  assert.match(app, /async function doLogin\([\s\S]*?pendingReadPositionRestore\.value = true;[\s\S]*?await restoreSavedReadPosition\(\{ forceNewest: true \}\)/);
  // In-session channel switches still restore the channel's saved position.
  assert.match(app, /void restoreSavedReadPosition\(\);/);
  assert.match(app, /function restoreSavedReadPosition\(options\?: \{ forceNewest\?: boolean \}\)/);
  assert.match(app, /function handlePageHideFlush\(\) \{\s*saveReadPosition\(\);\s*flushPendingPersists\(\);\s*\}/);
  assert.match(app, /'messages-scroll--anchoring': initialChatAnchorPending \|\| pendingReadPositionRestore/);
  assert.match(css, /\.messages-scroll \{[\s\S]*?overflow-anchor: none;/);
});

test("scroll clipping leaves room for the ended-chain stamp outside its message slot", () => {
  assert.match(css, /\.chain-ended-stamp \{[\s\S]*?bottom: -34px;/);
  assert.match(
    css,
    /\.messages-scroll\.timeline-scrolling \.message-timeline-slot \{[\s\S]*?overflow-clip-margin: 48px;/
  );
});

test("a missing restore target falls back to the newest messages instead of stale pixels", () => {
  assert.doesNotMatch(app, /root\.scrollTop = position\.scrollTop/);
  assert.match(app, /function restoreSavedReadPosition[\s\S]*?loadUntilMessageVisible\(position\.messageId, token\)/);
});

test("the message list watch does not re-enter an active read-position restore", () => {
  assert.match(app, /store\.loadingInitialMessages \|\| readPositionRestoreActive\) return;\s*void restoreSavedReadPosition\(\);/);
  assert.match(app, /function finishReadPositionRestore[\s\S]*?readPositionRestoreActive = false;/);
});

test("the load banner overlays the scroll viewport without pushing message content", () => {
  assert.match(app, /class="message-load-banner"[\s\S]*?ref="scroller"/);
  assert.match(css, /\.message-load-banner \{[\s\S]*?position: absolute;[\s\S]*?transform: translateX\(-50%\);/);
  assert.doesNotMatch(css, /\.message-load-banner \{[\s\S]*?margin: 2px auto 10px;/);
});

test("scrolling near the top edge loads older history before the idle timer", () => {
  assert.match(app, /function handleMessagesScroll\(\)[\s\S]*?if \(el\.scrollTop < 180\) void loadTimelineEdgesAfterScroll\(\);/);
  assert.match(app, /function loadTimelineEdgesAfterScroll[\s\S]*?loadingHistoryFromScroll = true;/);
});

test("prayer card photos reserve their box from the source image dimensions", () => {
  assert.match(app, /function prayerImagePresentationStyle\(imageMessageId: number\)[\s\S]*?messageImagePresentationStyle\(source\)/);
  assert.match(app, /class="image-preview-button prayer-image"[\s\S]*?:style="prayerImagePresentationStyle\(prayerPayload\(row\.message\)\.imageMessageId!\)"/);
  assert.match(app, /class="image-preview-button prayer-image"[\s\S]*?:style="prayerImagePresentationStyle\(update\.imageMessageId\)"/);
});

test("timeline measurements consume the anchor captured on the last active scroll frame", () => {
  assert.match(app, /if \(timelineScrollActive\.value\) \{[\s\S]*?pendingTimelineAnchor = visibleTimelineAnchor\(root\)/);
  assert.match(app, /const anchor = root \? pendingTimelineAnchor \|\| visibleTimelineAnchor\(root\) : null;/);
  assert.match(app, /activeReadAnchor = newestChatReadAnchor\(readPositionRestoreToken\);\s*pendingTimelineAnchor = null;/);
});

test("music manager supports search, four sort modes, and manual movement controls", () => {
  assert.match(musicManager, /v-model="query" type="search"/);
  for (const value of ["manual", "heat", "uploaded", "filename"]) assert.match(musicManager, new RegExp(`value: "${value}"`));
  assert.match(musicManager, /movePlaylistTrack\(activePlaylist, track\.id, -1\)[\s\S]*?movePlaylistTrack\(activePlaylist, track\.id, 1\)/);
  assert.match(css, /\.music-manager-toolbar \{[\s\S]*?display: flex;/);
});

test("music manager offers library navigation, playlists, multi-select, and compact shared cards", () => {
  assert.match(musicManager, />全部诗歌</);
  assert.match(musicManager, />我的收藏</);
  assert.match(musicManager, />歌单列表</);
  assert.match(musicManager, /创建歌单[\s\S]*?@click="createPlaylist"|@click="createPlaylist"[\s\S]*?创建歌单/);
  assert.match(musicManager, /toggleSelectionMode[\s\S]*?toggleTrackSelected/);
  assert.match(musicManager, /addSelectedToPlaylist[\s\S]*?deleteSelectedTracks/);
  assert.match(musicManager, /@click="openPlaylistPicker\(activePlaylist\)"/);
  assert.match(musicManager, /v-if="shareTarget"[\s\S]*?分享到[\s\S]*?v-model\.number="shareChannelId"/);
  assert.match(musicManager, /v-model="shareDescription"/);
  assert.match(musicManager, /sharePlaylist[\s\S]*?\/share[\s\S]*?description: shareDescription\.value[\s\S]*?shareStatus/);
  assert.match(app, /function sharedMusicPlaylistDescription[\s\S]*?messagePayloadRecord/);
  assert.match(messageRow, /class="music-playlist-message-text"[\s\S]*?class="music-playlist-message-card"/);
  assert.doesNotMatch(messageRow, /music-playlist-message-card[\s\S]{0,500}music-playlist-message-description/);
  assert.doesNotMatch(messageRow, /music-playlist-message-card[\s\S]{0,500}ownerName \}\} 分享的歌单/);
  assert.match(app, /onOpenSharedPlaylist: openSharedMusicPlaylistFromTap/);
  assert.match(app, /openSharedMusicPlaylistFromTap[\s\S]*?suppressNextTapUntil/);
  assert.match(app, /openMusicManager\(\{ kind: "playlist", id: playlist\.id \}\)/);
  assert.match(messageRow, /music-playlist-message-card[\s\S]*?@pointerdown\.stop="emit\('longpress-begin', message, \$event\)"/);
  assert.match(app, /onLongpressBegin: beginMessageLongPress/);
  assert.match(server, /app\.post\("\/api\/music\/playlists\/:id\/share"[\s\S]*?description: z\.string\(\)\.trim\(\)\.max\(500\)[\s\S]*?payload:[\s\S]*?description: body\.description/);
  assert.match(css, /\.music-playlist-bubble \{[\s\S]*?width: fit-content;/);
  assert.match(css, /\.music-playlist-cluster \{[\s\S]*?width: fit-content;/);
  assert.match(css, /\.music-playlist-message-card \{[\s\S]*?width: min\(320px,/);
});

test("fixed-size icon buttons remove native padding so iPad WebKit centers their SVGs", () => {
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectorsWithZeroPadding = new Set(
    [...cssWithoutComments.matchAll(/([^{}]+)\{([^{}]*\bpadding:\s*0;[^{}]*)\}/g)].flatMap((match) =>
      match[1]
        .split(",")
        .map((selector) => selector.trim())
        .filter(Boolean)
    )
  );

  for (const selector of [
    ".icon-btn",
    ".notification-nudge",
    ".favorite-remove",
    ".channel-row-action",
    ".pin-toggle",
    ".message-select-btn",
    ".inline-audio-actions button",
    ".inline-audio-play",
    ".voice-play",
    ".preview-play",
    ".mini-icon-btn",
    ".preview-control",
    ".score-preview-pager button",
    ".admin-account-avatar-action",
    ".music-manager-icon-btn",
    ".music-manager-play",
    ".music-manager-heart",
    ".music-manager-playlist-actions button",
    ".music-manager-score-pages figcaption button"
  ]) {
    assert.ok(selectorsWithZeroPadding.has(selector), `${selector} must reset native button padding`);
  }
});

test("music track detail and previews keep controls outside iPhone safe areas", () => {
  assert.match(
    css,
    /\.music-manager-detail > header \{[\s\S]*?padding: 8px calc\(10px \+ var\(--safe-right\)\) 8px 14px;/
  );
  assert.match(
    css,
    /\.music-manager-detail-body \{[\s\S]*?padding: 12px calc\(14px \+ var\(--safe-right\)\) calc\(16px \+ var\(--safe-bottom\)\) calc\(14px \+ var\(--safe-left\)\);/
  );
  assert.match(
    css,
    /\.music-manager-preview \{[\s\S]*?padding: calc\(var\(--safe-top\) \+ 8px\) calc\(var\(--safe-right\) \+ 10px\) calc\(var\(--safe-bottom\) \+ 10px\) calc\(var\(--safe-left\) \+ 10px\);/
  );
  assert.match(
    css,
    /@media \(max-width: 760px\) \{[\s\S]*?\.music-manager-detail > header \{[\s\S]*?min-height: calc\(56px \+ var\(--safe-top\)\);[\s\S]*?padding-top: calc\(8px \+ var\(--safe-top\)\);[\s\S]*?padding-left: calc\(14px \+ var\(--safe-left\)\);/
  );
});

test("the photo picker uploads every selected image", () => {
  assert.match(composerBar, /ref="photoInput"[^>]*accept="image\/\*"[^>]*multiple[^>]*@change="handlePickedFiles"/);
  assert.match(app, /async function handlePickedFiles[\s\S]*?Array\.from\(input\.files \|\| \[\]\)[\s\S]*?await uploadIncomingFiles\(files\)/);
  assert.match(uploadsLogic, /async function uploadIncomingFiles[\s\S]*?for \(const file of allowed\)[\s\S]*?await uploadPickedFile\(file\)/);
});

test("the chat room takes pasted and dropped files behind a drop mask", () => {
  assert.match(composerBar, /@paste="handleComposerPaste"/);
  assert.match(uploadsLogic, /function handleComposerPaste[\s\S]*?clipboardUploadFiles\(event\.clipboardData\)[\s\S]*?uploadIncomingFiles\(files\)/);
  assert.match(app, /class="chat-pane"[^>]*@dragenter="handleChatDragEnter"[^>]*@dragover="handleChatDragOver"[^>]*@dragleave="handleChatDragLeave"[^>]*@drop="handleChatDrop"/);
  assert.match(app, /v-if="chatDragActive" class="chat-drop-mask"/);
  assert.match(uploadsLogic, /const handleChatDrop = chatDropZone\.drop/);
  assert.match(dropZoneLogic, /function dragover\(event: DragEvent\)[\s\S]*?event\.preventDefault\(\)/);
  assert.match(dropZoneLogic, /function drop\(event: DragEvent\)[\s\S]*?options\.onFiles\(filesFromDataTransfer\(event\.dataTransfer\)\)/);
  assert.match(css, /\.chat-drop-mask \{[\s\S]*?pointer-events: none;/);
  // While the story workspace covers the chat pane its drops must not publish
  // into the channel.
  assert.match(app, /dragBlocked: \(\) => !!storyActorId\.value/);
  assert.match(uploadsLogic, /enabled: \(\) => !options\.dragBlocked\?\.\(\)/);
});

test("story surfaces accept dragged photos: the workspace starts a draft, the composer appends to it", () => {
  assert.match(storyWorkspace, /class="story-scroll"[^>]*@dragenter="storyDragEnter"[^>]*@dragover="storyDragOver"[^>]*@dragleave="storyDragLeave"[^>]*@drop="storyDrop"/);
  assert.match(storyWorkspace, /v-if="storyDropActive" class="story-drop-mask story-workspace-drop-mask"/);
  assert.match(storyWorkspace, /if \(!composerOpen\.value\) composerOpen\.value = true;\s*\n?\s*void nextTick\(\(\) => composerRef\.value\?\.addFiles\(photos\)\)/);
  assert.match(storyComposer, /class="story-composer-body"[^>]*@submit\.prevent="submit"[^>]*@dragenter="dropDragEnter"/);
  assert.match(storyComposer, /v-if="dropActive" class="story-drop-mask"/);
  assert.match(storyComposer, /defineExpose\(\{ addFiles \}\)/);
  assert.match(storyComposer, /const photos = files\.filter\(isImageFile\)/);
  assert.match(storiesCss, /\.story-drop-mask \{[\s\S]*?pointer-events: none;/);
});

test("music actions use the server-authorized track ownership flag", () => {
  assert.match(app, /function isManageableMusicMessage[\s\S]*?musicTracks\.value\.some\(\(track\) => track\.id === message\.id && track\.canManage\)/);
  assert.match(app, /function openMusicTrackInManager[\s\S]*?openMusicManager\(\{ kind: "track", id: message\.id \}\)/);
  assert.match(musicManager, /v-if="track\.canManage"/);
});

test("mobile settings categories run horizontally across the top", () => {
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*?\.settings-modal \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\);[\s\S]*?grid-template-rows: auto minmax\(0, 1fr\);/);
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*?\.settings-nav \{[\s\S]*?display: flex;[\s\S]*?overflow-x: auto;/);
});

test("pinned editor is a compact single-column dialog without a visible title bar", () => {
  assert.match(app, /<PinnedMessageEditor\s+v-if="showPinnedEditor"[\s\S]*?@close="showPinnedEditor = false"[\s\S]*?@save="savePinnedEditor"[\s\S]*?@clear="clearPinned"/);
  assert.match(pinnedMessageEditor, /aria-label="编辑置顶消息"[\s\S]*?class="small-modal pinned-editor-modal"/);
  assert.match(pinnedMessageEditor, /<section[\s\S]*?class="modal-shell"[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"[\s\S]*?aria-label="编辑置顶消息"[\s\S]*?v-backdrop-click="\(\) => \{ emit\('close'\); \}"/);
  assert.doesNotMatch(pinnedMessageEditor, /<strong>编辑置顶消息<\/strong>/);
  assert.match(pinnedMessageEditor, /class="pinned-editor-block-actions"/);
  assert.match(pinnedMessageEditor, /添加文字/);
  assert.match(css, /\.pinned-editor-modal \{[\s\S]*?grid-template-rows: minmax\(0, 1fr\);/);
});

test("browsing a playlist leaves the active audio alone while clicking a track switches and plays it", () => {
  const sourceSelection = app.match(/function selectMusicSource\([\s\S]*?\n\}/)?.[0] ?? "";
  assert.doesNotMatch(sourceSelection, /setMusicAudioTrack|currentMusicTrackId\.value\s*=/);
  assert.match(musicPlayer, /const currentTrack = computed\(\(\) =>[\s\S]*?options\.tracks\.value\.find/);
  assert.match(app, /function selectMusicTrack[\s\S]*?selectMusicTrackCore\(track\)/);
  assert.match(musicPlayer, /function selectTrack[\s\S]*?pushMusicPlaybackHistory[\s\S]*?setAudioTrack\(track\)[\s\S]*?void play\(\)/);
  assert.match(musicPlayer, /function shiftTrack[\s\S]*?takePreviousMusicTrack/);
});

test("music restores account state and defaults new listeners to shuffle", () => {
  assert.match(musicPlayer, /const playbackMode = ref<MusicPlaybackMode>\("shuffle"\)/);
  assert.match(musicPlayer, /activateAccount[\s\S]*?Date\.parse\(local\.updatedAt\)[\s\S]*?Date\.parse\(server\.updatedAt\)/);
  assert.match(musicPlayer, /pendingRestoredProgressMs[\s\S]*?handleMetadataLoaded[\s\S]*?audio\.currentTime/);
  assert.match(musicPlayer, /runtime\.setInterval\(\(\) => \{\s*if \(playing\.value\) persistPlaybackState\(true\);\s*\}, MUSIC_STATE_SYNC_INTERVAL_MS\)/);
  assert.match(musicPlayer, /function handleSeeked\(\)[\s\S]*?persistPlaybackState\(true\)/);
  assert.match(musicPlayer, /addEventListener\("seeked", handleSeeked\)/);
});

test("music manager overlay is composited above message water effects", () => {
  assert.match(app, /<MusicManager\s+v-if="musicManagerOpen"/);
  assert.match(css, /\.music-manager-shell \{[\s\S]*?position: fixed;[\s\S]*?z-index: 3[0-9];/);
});

test("wallpaper labels adapt sender names without changing system notices", () => {
  assert.match(app, /"--wallpaper-label-text": wallpaperLabelText\.value/);
  assert.match(app, /syncWallpaperLabelToneFromImage/);
  assert.match(css, /\.sender-line \{[\s\S]*?color: var\(--wallpaper-label-text\);[\s\S]*?text-shadow: var\(--wallpaper-label-shadow\);/);
  const systemBubbleRule = css.match(/\.message-row\.system \.bubble,\s*\.message-row\.mine\.system \.bubble \{([^}]*)\}/)?.[1] ?? "";
  assert.match(systemBubbleRule, /color: var\(--muted\);/);
  assert.doesNotMatch(systemBubbleRule, /text-shadow|font-weight/);
});

test("reaction details use distinct polished icon treatments", () => {
  assert.match(css, /\.reaction-detail \{[\s\S]*?font-size: 12px;/);
  assert.match(css, /\.reaction-like svg \{[\s\S]*?linear-gradient/);
  assert.match(css, /\.reaction-favorite svg \{[\s\S]*?linear-gradient/);
});

test("composer autosizes through twelve rows while controls keep their dimensions", () => {
  assert.match(app, /useComposerAutosize\(composerInput, input\)/);
  const autosize = fs.readFileSync(new URL("./features/composer/useComposerAutosize.ts", import.meta.url), "utf8");
  assert.match(autosize, /composerHeightForContent\(contentHeight\)/);
  assert.match(css, /\.composer textarea \{[\s\S]*?max-height: min\(280px, calc\(var\(--app-height\) \* 0\.4\)\);/);
  assert.match(css, /\.composer-main \{[\s\S]*?align-items: center;/);
});

test("the profile settings entry opens complete self-service account controls", () => {
  assert.match(app, /async function openSettings\(tab: SettingsTab = "account"\)/);
  assert.match(settingsPanel, /settingsTab === 'account'[\s\S]*?>账号<[\s\S]*?class="account-avatar-card"/);
  assert.match(accountSettingsLogic, /uploadOwnAvatar[\s\S]*?\/api\/me\/avatar/);
  assert.match(accountSettingsLogic, /saveOwnProfile[\s\S]*?\/api\/me\/profile/);
  assert.match(accountSettingsLogic, /changeOwnPassword[\s\S]*?\/api\/auth\/change-password/);
  assert.match(accountSettingsLogic, /deleteOwnAccount[\s\S]*?\/api\/me\/account/);
  assert.match(server, /app\.patch\("\/api\/me\/profile", \{ preHandler: requireAuth \}/);
  assert.match(server, /app\.post\("\/api\/me\/avatar", \{ preHandler: requireAuth \}/);
  assert.match(server, /app\.delete\("\/api\/me\/account", \{ preHandler: requireAuth \}/);
  assert.match(server, /至少需要保留一个管理员/);
  assert.match(server, /accountId: null,[\s\S]*?displayName: "已注销用户"[\s\S]*?await tx\.account\.delete/);
});

test("settings and admin panels own their panel-exclusive state instead of receiving it from App.vue", () => {
  assert.match(app, /<SettingsPanel\s+v-if="showSettings" :settings="settingsPanelBindings" @deleted="handleOwnAccountDeleted" \/>/);
  assert.doesNotMatch(app, /:account="accountSettings"/);
  assert.doesNotMatch(app, /uploadOwnAvatar|saveOwnProfile|changeOwnPassword|deleteOwnAccount/);
  assert.match(settingsPanel, /useAccountSettings\(\{ onDeleted: \(\) => emit\("deleted"\) \}\)/);
  assert.match(settingsPanel, /async function chooseTheme[\s\S]*?\/api\/me\/preferences/);
  assert.match(settingsPanel, /async function saveBiblePreference[\s\S]*?bibleSettingsMsg/);
  assert.match(adminPanel, /const updateStartDisabled = computed/);
  assert.doesNotMatch(app, /const updateStartDisabled = computed/);
});

test("update flow detects commit hash and time and lets admins pick a target commit", () => {
  assert.match(adminUpdateRoutes, /currentCommit: build\?\.commit \?\? null/);
  assert.match(adminUpdateRoutes, /latestCommit,\s*commits,/);
  assert.match(adminUpdateRoutes, /commitDiffers = !!\(build\?\.commit && latestCommit && build\.commit !== latestCommit\.sha\)/);
  assert.match(adminUpdateRoutes, /isSafeUpdateCommit\(requested\)[\s\S]*?resolveUpdateCommit\(requested, commits\)[\s\S]*?UPDATE_COMMIT: targetCommit/);
  assert.match(selfUpdateScript, /UPDATE_COMMIT="\$\{UPDATE_COMMIT:-\}"/);
  assert.match(selfUpdateScript, /checkout_target\(\)[\s\S]*?checkout --detach/);
  assert.match(selfUpdateScript, /npm run build:info/);
  assert.match(app, /const selectedUpdateCommit = ref\(""\)/);
  assert.match(app, /selectedUpdateCommit\.value = result\.latestCommit\?\.sha \|\| ""/);
  assert.match(app, /commit: selectedUpdateCommit\.value \|\| undefined/);
  assert.match(adminPanel, /v-model="selectedUpdateCommit"[\s\S]*?v-for="commit in updateCheck\.commits"/);
  assert.match(adminPanel, /commit\.short \}\} · \{\{ adminDate\(commit\.committedAt\)/);
  assert.match(adminPanel, /const currentBuildLabel = computed/);
  assert.match(adminPanel, /serverVersion\.value\?\.commit/);
});

test("composer swaps one compact trailing action between more and a connection-aware send", () => {
  assert.match(composerBar, /v-if="canSendText"[\s\S]*?class="send-btn composer-edge-btn composer-send-btn"[\s\S]*?:disabled="!canSubmitText"/);
  assert.match(composerBar, /<button v-else class="icon-btn composer-edge-btn"[\s\S]*?aria-label="更多功能"/);
  assert.match(composerBar, /v-if="composerSendStatus"\s+class="composer-send-status"[\s\S]*?aria-live="polite"/);
  assert.match(app, /const canSubmitText = computed\(\(\) => canSendText\.value && socketReadyToSend\.value && !messageSendPending\.value\)/);
  assert.match(css, /\.composer-main \{[\s\S]*?gap: 0;/);
  assert.match(css, /\.composer-main \.composer-edge-btn \{[\s\S]*?width: 30px;[\s\S]*?flex: 0 0 30px;[\s\S]*?padding: 0;/);
  assert.match(css, /\.composer-main \.composer-send-btn:disabled \{[\s\S]*?cursor: not-allowed;[\s\S]*?opacity: 0\.48;/);
});

test("clicking the message display closes an open more-tools drawer", () => {
  assert.match(app, /class="messages-scroll"[\s\S]*?@click\.capture="closeComposerMorePanel"/);
  assert.match(app, /function closeComposerMorePanel\(\) \{\s*if \(composerPanel\.value === "more"\) composerPanel\.value = null;\s*\}/);
});

test("original image selection is a small unchecked control on the photo tile", () => {
  assert.match(app, /const keepOriginalImages = ref\(false\)/);
  assert.match(composerBar, /class="tool-tile-wrap photo-tool-wrap"[\s\S]*?class="original-image-corner"[\s\S]*?>原图</);
  assert.doesNotMatch(app, /class="original-image-toggle"/);
  assert.match(css, /\.original-image-corner \{[\s\S]*?position: absolute;[\s\S]*?bottom: -1px;/);
  assert.match(css, /\.original-image-check \{[\s\S]*?width: 14px;[\s\S]*?border-radius: 50%;/);
});

test("the admin-only log workspace combines sessions, music progress, and usage activity", () => {
  assert.match(server, /app\.get\("\/api\/admin\/activity-logs", \{ preHandler: requireAdmin \}, adminActivityLogs\)/);
  assert.match(server, /CREATE TABLE IF NOT EXISTS account_activity_logs/);
  assert.match(server, /kind: "channel_view"/);
  assert.match(server, /kind: "message_sent"/);
  assert.match(app, /isLogRoute && store\.account\?\.isAdmin/);
  assert.doesNotMatch(app, /@click="openAdminPage\('loginLogs'\)"/);
  assert.match(app, /activityLogFilterOptions[\s\S]*?"session"[\s\S]*?"music"[\s\S]*?"usage"/);
  assert.match(musicPlayer, /\/api\/music\/tracks\/\$\{session\.trackId\}\/progress/);
  assert.match(app, /本次在线 \{\{ activityDuration\(log\.durationMs\) \}\}/);
  assert.match(app, /当时服务器 v\{\{ log\.latestVersion \}\}/);
});

test("score pages can be managed individually and paged in preview", () => {
  assert.match(musicManager, /moveScorePage\(score, pageIndex, -1\)[\s\S]*?moveScorePage\(score, pageIndex, 1\)/);
  assert.match(musicManager, /removeScorePage\(score, page\)/);
  assert.match(mediaPreviewModal, /class="score-preview-pager"[\s\S]*?上一页歌谱[\s\S]*?下一页歌谱/);
  assert.match(css, /\.score-preview-pager \{[\s\S]*?bottom: calc\(var\(--safe-bottom\) \+ 12px\);/);
  assert.match(css, /\.score-preview-pager button \{[\s\S]*?background: rgba\(20, 20, 20, 0\.24\);/);
});

test("prayer update editor dialog lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<PrayerUpdateEditor\s+v-if="pendingPrayerUpdate"[\s\S]*?@close="closePrayerUpdateEditor"[\s\S]*?@submit="publishPrayerUpdate"/);
  assert.doesNotMatch(app, /prayer-update-modal/);
  assert.match(prayerUpdateEditor, /<section class="modal-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(prayerUpdateEditor, /<form class="small-modal prayer-update-modal" @submit\.prevent="emit\('submit'\)">/);
  assert.match(prayerUpdateEditor, /closeLabel: "关闭最新动态编辑"/);
  assert.match(prayerUpdateEditor, /:aria-label="closeLabel"/);
  assert.match(prayerUpdateEditor, /ref="prayerUpdateTextarea"/);
  assert.match(prayerUpdateEditor, /class="prayer-update-photo-chip"/);
  assert.match(prayerUpdateEditor, /aria-label="移除照片"/);
  assert.match(prayerUpdateEditor, /class="hidden"[\s\S]*?type="file"[\s\S]*?accept="image\/\*"/);
  assert.match(prayerUpdateEditor, /更新并推送/);
});

test("channel editor dialog lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<ChannelEditorDialog\s+v-if="showChannelEditor"[\s\S]*?@close="closeChannelEditor"[\s\S]*?@submit="saveChannelEditor"/);
  assert.doesNotMatch(app, /channel-editor-modal/);
  assert.match(channelEditorDialog, /<section class="modal-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(channelEditorDialog, /<form class="small-modal channel-editor-modal" @submit\.prevent="emit\('submit'\)">/);
  assert.match(channelEditorDialog, /aria-label="关闭频道设置"/);
  assert.match(channelEditorDialog, /channel-editor-icon-picker upload-icon-trigger/);
  assert.match(channelEditorDialog, /class="direct-name-suggestions"[\s\S]*?aria-label="私聊名称备选"/);
  assert.match(channelEditorDialog, /aria-label="频道列表底色"/);
  assert.match(channelEditorDialog, /canSubmitChannelDraft\(draft, busy\)/);
});

test("member picker dialog lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<MemberPickerDialog\s+v-if="memberPickerOpen"[\s\S]*?@close="closeMemberPicker"[\s\S]*?@submit="addSelectedMembers"[\s\S]*?@toggle="toggleMemberPickerAccount"/);
  assert.doesNotMatch(app, /v-if="memberPickerOpen" class="modal-shell"/);
  assert.match(memberPickerDialog, /<section class="modal-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(memberPickerDialog, /<form class="small-modal member-picker-modal" @submit\.prevent="emit\('submit'\)">/);
  assert.match(memberPickerDialog, /aria-label="关闭添加成员"/);
  assert.match(memberPickerDialog, /class="member-picker-row"[\s\S]*?selected: selectedIds\.includes\(candidateKey\(candidate\)\)/);
  assert.match(memberPickerDialog, /class="online-dot"[\s\S]*?aria-label="在线"/);
  assert.match(memberPickerDialog, /没有可添加的人/);
  assert.match(memberPickerDialog, /:disabled="busy \|\| !selectedIds\.length"/);
});

test("owner transfer dialog lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<OwnerTransferDialog\s+v-if="ownerTransferOpen"[\s\S]*?@close="closeOwnerTransfer"[\s\S]*?@submit="transferOwnedChannelAndLeave"/);
  assert.doesNotMatch(app, /v-if="ownerTransferOpen" class="modal-shell"/);
  assert.doesNotMatch(app, /member-picker-modal/);
  assert.match(ownerTransferDialog, /<section class="modal-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(ownerTransferDialog, /<form class="small-modal member-picker-modal" @submit\.prevent="emit\('submit'\)">/);
  assert.match(ownerTransferDialog, /aria-label="关闭负责人移交"/);
  assert.match(ownerTransferDialog, /class="owner-transfer-note"/);
  assert.match(ownerTransferDialog, /selected: successorId === candidate\.accountId/);
  assert.match(ownerTransferDialog, /还没有可接任的成员，请先添加成员。/);
  assert.match(ownerTransferDialog, /class="primary-btn owner-transfer-submit"[\s\S]*?指定并退出/);
});

test("notification prompt dialog lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<NotificationPromptDialog\s+v-if="notificationPromptOpen"[\s\S]*?@send-test="sendTestNotification"[\s\S]*?@enable="enableNotifications"/);
  assert.doesNotMatch(app, /notification-check-modal/);
  assert.match(notificationPromptDialog, /<section class="modal-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(notificationPromptDialog, /aria-label="关闭通知体检"/);
  assert.match(notificationPromptDialog, /class="notification-check-bell"[\s\S]*?level-\$\{nudgeLevel\}/);
  assert.match(notificationPromptDialog, /发送测试通知/);
  assert.match(notificationPromptDialog, /:disabled="busy \|\| !supported \|\| permission === 'denied'"/);
  assert.match(notificationPromptDialog, /更多设置/);
});

test("appearance image picker dialog lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<AppearanceImagePicker\s+v-if="appearanceImagePicker"[\s\S]*?@close="closeAppearanceImagePicker"[\s\S]*?@select="selectAppearanceImage"/);
  assert.doesNotMatch(app, /appearance-picker-modal/);
  assert.match(appearanceImagePicker, /<section class="modal-shell appearance-picker-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(appearanceImagePicker, /aria-label="关闭图片选择"/);
  assert.match(appearanceImagePicker, /aria-label="图片显示方式"/);
  assert.match(appearanceImagePicker, /class="appearance-picker-current"/);
  assert.match(appearanceImagePicker, /active: image\.fileName === selection/);
  assert.match(appearanceImagePicker, /还没有可选图片。上传后会自动选中为当前草稿。/);
});

test("forward action sheet lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<ForwardActionSheet\s+v-if="forwardActionSheetOpen"[\s\S]*?@close="forwardActionSheetOpen = false"[\s\S]*?@choose="chooseForwardMode"/);
  assert.doesNotMatch(app, /forward-action-sheet/);
  assert.match(forwardActionSheet, /<section class="modal-shell forward-sheet-shell" v-backdrop-click="\(\) => \{ emit\('close'\); \}">/);
  assert.match(forwardActionSheet, /class="forward-action-sheet" role="dialog" aria-label="选择转发方式"/);
  assert.match(forwardActionSheet, /emit\('choose', 'separate'\)[\s\S]*?逐条转发/);
  assert.match(forwardActionSheet, /emit\('choose', 'merged'\)[\s\S]*?合并转发/);
  assert.match(forwardActionSheet, /class="forward-action-cancel"/);
});

test("media preview modal lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<MediaPreviewModal\s+v-if="previewMessage"[\s\S]*?@close="closePreviewMessage"[\s\S]*?@shift-score="shiftMusicScorePreview"/);
  assert.doesNotMatch(app, /media-preview-modal/);
  assert.match(mediaPreviewModal, /<section[\s\S]*?class="modal-shell media-preview-shell"[\s\S]*?:class="\{ image: message\.type === 'image', video: isVideoMessage\(message\), score: pinnedImage\?\.score \}"[\s\S]*?v-backdrop-click="\(\) => \{ emit\('close'\); \}"[\s\S]*?>/);
  assert.match(mediaPreviewModal, /aria-label="关闭预览"/);
  assert.match(mediaPreviewModal, /class="media-preview-video"[\s\S]*?controls[\s\S]*?autoplay[\s\S]*?playsinline/);
  assert.match(mediaPreviewModal, /<PdfViewer[\s\S]*?@close="emit\('close'\)"/);
});

test("pinned message viewer lives outside App.vue with the modal-shell contract intact", () => {
  assert.match(app, /<PinnedMessageViewer\s+v-if="!showingFavoriteSurface && visiblePinned && pinnedExpanded"[\s\S]*?@close="pinnedExpanded = false"[\s\S]*?@ack="collapsePinned"[\s\S]*?@open-image="openPinnedImage"/);
  assert.doesNotMatch(app, /pinned-view-modal/);
  assert.match(pinnedMessageViewer, /<section[\s\S]*?class="modal-shell pinned-view-shell"[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"[\s\S]*?aria-label="置顶消息"[\s\S]*?v-backdrop-click="\(\) => \{ emit\('close'\); \}"[\s\S]*?>/);
  assert.match(pinnedMessageViewer, /class="pinned-view-head"[\s\S]*?\{\{ pinnedText \}\}[\s\S]*?\{\{ pinnedSummary \}\}/);
  assert.match(pinnedMessageViewer, /class="pin-card-body pinned-view-body"/);
  assert.match(pinnedMessageViewer, /class="primary-btn pinned-ack-btn"[\s\S]*?朕知道了/);
  assert.match(app, /:chain="visiblePinned\.kind === 'message'[\s\S]*?@join="joinPinnedChain"/);
  assert.match(pinnedMessageViewer, /chain && !chainEnded\(chain\)[\s\S]*?emit\('join'\)[\s\S]*?参与接龙/);
});

test("App.vue contains no modal-shell blocks; dialogs live in focused components", () => {
  const occurrences = app.match(/class="modal-shell/g)?.length ?? 0;
  assert.ok(
    occurrences === 0,
    `App.vue contains no modal-shell blocks (found ${occurrences}); dialogs live in focused components`
  );
});
