import type { ThemeFont, ThemeSurface } from "./themes.js";
import type { BibleStudyReading } from "./bibleStudy.js";
import type { RainbowOrbitSettings } from "./rainbowOrbit.js";
import type { HandwritingGlobalSettings, HandwritingPreferencesDTO } from "./handwriting.js";

export type ActorKind = "human" | "virtual" | "system";
export type MessageType = "text" | "image" | "file" | "music_playlist" | "chain" | "prayer" | "grace" | "sermon_request" | "why_topic_card" | "bible_session" | "bible_copywork" | "bible_note" | "chat_record" | "handwriting" | "system";
export type MessageEffect = "flash" | "shine" | "shake" | "fly" | "drip" | "rain" | "oops" | "sunburst" | "marquee" | "water" | "dripGooey";
export type PrayerStatus = "active" | "closed" | "answered";

export interface ActorDTO {
  id: number;
  kind: ActorKind;
  username: string;
  displayName: string;
  avatarPath?: string | null;
}

export interface ReplyPreviewDTO {
  id: number;
  content: string;
  type: MessageType;
  senderName: string;
}

export interface ChainPayload {
  topic: string;
  body?: string;
  bodyFormat?: "markdown";
  schemaVersion?: 2;
  ended?: {
    at: string;
    byActorId: number;
    byName: string;
  };
  participation?: {
    mode: "required_single_choice" | "required_multiple_choice";
    options: ChainChoiceOption[];
    allowCustom: true;
  };
  participants: Array<{
    actorId: number;
    name: string;
    text: string;
    at: string;
    selection?: ChainParticipantSelection;
  }>;
}

export interface ChainChoiceOption {
  id: string;
  label: string;
}

export type ChainParticipantSelection =
  | { kind: "option"; optionId: string; label: string }
  | { kind: "custom"; label: string }
  | {
      kind: "multiple";
      options: Array<{ optionId: string; label: string }>;
      customLabel?: string;
    };

export interface ChainCreateConfigInput {
  requiredSelection: true;
  allowMultiple?: boolean;
  options: string[];
}

export type ChainSelectionInput =
  | { kind: "option"; optionId: string }
  | { kind: "custom"; text: string }
  | { kind: "multiple"; optionIds: string[]; customText?: string };

export interface MessageEffectPayload {
  effect?: MessageEffect;
}

export interface PrayerPayload extends MessageEffectPayload {
  kind: "prayer";
  status: PrayerStatus;
  statusAt?: string;
  statusBy?: string;
  sourcePrayerMessageId?: number | null;
  latestUpdateAt?: string;
  latestUpdateBy?: string;
  imageMessageId?: number | null;
  updates?: Array<{ content: string; at: string; by?: string; imageMessageId?: number }>;
  prayerCount: number;
  prayerActionCount: number;
  currentUserPrayed: boolean;
  prayedBy: Array<{
    accountId: number;
    displayName: string;
    avatarPath?: string | null;
    latestPrayedAt: string;
    times: number;
  }>;
  aiSuggestions?: AiSuggestionDTO[];
  aiSuggestionSuccessCount?: number;
  aiSuggestionMaxSuccess?: number;
}

export interface GraceImage {
  fileName: string;
  width: number | null;
  height: number | null;
}

export interface GracePayload extends MessageEffectPayload {
  kind: "grace";
  sourceStoryId?: number;
  nativeVoice?: GraceVoice | null;
  sourceGraceMessageId?: number | null;
  latestUpdateAt?: string;
  latestUpdateBy?: string;
  voiceMessageId?: number | null;
  imageMessageId?: number | null;
  voice?: VoicePayload | null;
  images?: GraceImage[];
  updates?: Array<{ content: string; at: string; by?: string; imageMessageId?: number; images?: GraceImage[] }>;
  gratitudeCount: number;
  gratitudeActionCount: number;
  currentUserGrateful: boolean;
  gratefulBy: Array<{
    accountId: number;
    displayName: string;
    avatarPath?: string | null;
    latestGratefulAt: string;
    times: number;
  }>;
  aiSuggestions?: AiSuggestionDTO[];
  aiSuggestionSuccessCount?: number;
  aiSuggestionMaxSuccess?: number;
}

export interface GraceVoice {
  fileName: string;
  durationMs: number | null;
  mimeType: "audio/mp4";
}

export interface VoiceTranscriptWord {
  text: string;
  beginMs: number;
  endMs: number;
}

export interface VoicePayload {
  kind: "voice";
  durationMs?: number;
  waveform?: number[];
  mimeType?: string;
  transcript?: string;
  transcriptAt?: string;
  transcriptWords?: VoiceTranscriptWord[];
  transcriptProvider?: "mimo" | "paraformer";
}

export interface MessageDTO {
  id: number;
  channelId: number;
  clientRequestId?: string | null;
  sender: ActorDTO;
  content: string;
  type: MessageType;
  payload?: unknown;
  fileName?: string | null;
  fileSize?: number | null;
  scores?: MusicScoreDTO[];
  lyrics?: MusicLyricsDTO | null;
  voiceListened?: boolean;
  replyTo?: ReplyPreviewDTO | null;
  chainRootId?: number | null;
  chainVersion?: number | null;
  chainOwnerActorId?: number | null;
  createdAt: string;
  reactions?: MessageReactionsDTO;
  musicPlaylist?: MusicPlaylistDTO | null;
  bibleStudyReading?: BibleStudyReading;
  relayText?: string;
  relayMentions?: string[];
}

export interface MessageSearchResultDTO {
  id: number;
  channelId: number;
  channelName: string;
  senderName: string;
  content: string;
  createdAt: string;
  type?: MessageDTO["type"];
  fileName?: string | null;
  fileSize?: number | null;
}

export interface MessageSearchCursorDTO {
  id: number;
  createdAt: string;
}

export interface MessageSearchPageDTO {
  results: MessageSearchResultDTO[];
  nextCursor: MessageSearchCursorDTO | null;
}

export interface ChatRecordItemDTO {
  senderName: string;
  senderAvatarPath?: string | null;
  type: "text" | "image" | "file";
  content?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  voiceDurationMs?: number;
  imageWidth?: number;
  imageHeight?: number;
  sourceMessageId?: number;
  createdAt: string;
}

export interface ChatRecordPayloadDTO {
  kind: "chat_record";
  title: string;
  sourceChannelId: number;
  itemCount: number;
  truncated?: boolean;
  items: ChatRecordItemDTO[];
}

export interface MessageReactionsDTO {
  likeCount: number;
  likedBy: Array<{
    accountId: number;
    displayName: string;
    avatarPath?: string | null;
  }>;
  favoriteCount: number;
  currentUserLiked: boolean;
  currentUserFavorited: boolean;
}

export interface FavoriteMessageDTO {
  id: number;
  savedAt: string;
  channel: { id: number; name: string };
  message: MessageDTO;
}

export interface GraceFavoriteDTO {
  id: number;
  savedAt: string;
  own: boolean;
  favorited: boolean;
  channel: { id: number; name: string };
  message: MessageDTO;
}

export interface LikeNotificationDTO {
  id: number;
  channelId: number;
  messageId: number;
  senderName: string;
  likerName: string;
  createdAt: string;
}

export interface FavoriteNotificationDTO {
  id: number;
  channelId: number;
  messageId: number;
  senderName: string;
  favoriterName: string;
  createdAt: string;
}

export interface YouTubePlaylistEntryDTO {
  videoId: string;
  title: string;
}

export interface LinkPreviewDTO {
  url: string;
  title: string;
  description?: string;
  image?: string;
  siteName?: string;
  youtubeVideoId?: string;
  youtubePlaylist?: { id: string; entries: YouTubePlaylistEntryDTO[] };
}

export interface AdminMessageDTO {
  id: number;
  channelId: number;
  channelName: string;
  senderName: string;
  type: MessageType;
  content: string;
  fileName?: string | null;
  fileSize?: number | null;
  createdAt: string;
}

export interface AdminAttachmentDTO {
  id: string;
  kind: "upload" | "avatar" | "background";
  fileName: string;
  label: string;
  size: number;
  url?: string;
  createdAt?: string | null;
  messageId?: number | null;
  channelName?: string | null;
  ownerName?: string | null;
  usage: string[];
  exists: boolean;
}

export interface AdminBackupDTO {
  fileName: string;
  size: number;
  createdAt: string;
  url: string;
}

export interface PinnedDTO {
  id: number;
  kind: "notice" | "message";
  title?: string | null;
  content?: string | null;
  body?: PinnedBodyDTO | null;
  messageId?: number | null;
  message?: MessageDTO | null;
  version: number;
  dismissed?: boolean;
}

export type PinnedContentBlockDTO =
  | {
      id: string;
      type: "text";
      text: string;
    }
  | {
      id: string;
      type: "image" | "file";
      fileName: string;
      filePath: string;
      fileSize?: number | null;
    };

export interface PinnedBodyDTO {
  blocks: PinnedContentBlockDTO[];
}

export interface ChannelDTO {
  id: number;
  name: string;
  description: string;
  icon: string;
  listColor?: string | null;
  kind: "standard" | "direct" | "reception" | "why" | "aiLounge" | "music";
  isPrivate: boolean;
  isDefault: boolean;
  directKey?: string | null;
  receptionExpiresAt?: string | null;
  canManage?: boolean;
  canWrite?: boolean;
  canPin?: boolean;
  hasPrayerItems?: boolean;
  hasGraceItems?: boolean;
  memberCount: number;
  lastMessageId: number | null;
  pinned?: PinnedDTO | null;
}

export interface MusicTrackDTO {
  id: number;
  canManage: boolean;
  title: string;
  uploadedByName: string | null;
  fileName: string;
  fileSize: number;
  createdAt: string;
  heat: number;
  manualOrder: number;
  favorited?: boolean;
  scores: MusicScoreDTO[];
  lyrics: (Omit<MusicLyricsDTO, "cues"> & { cues?: MusicLyricsDTO["cues"] }) | null;
  background: string | null;
  lyricsText: string | null;
}

export type MusicPlaylistSourceKind = "library" | "favorites" | "playlist";
export type MusicPlaybackModeDTO = "playlist" | "single" | "shuffle";

export interface MusicPlaylistDTO {
  id: number;
  name: string;
  ownerAccountId: number;
  ownerName: string;
  isOwner: boolean;
  trackCount: number;
  tracks: MusicTrackDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface MusicPlaybackStateDTO {
  sourceKind: MusicPlaylistSourceKind;
  playlistId: number | null;
  trackId: number | null;
  progressMs: number;
  playbackMode: MusicPlaybackModeDTO;
  updatedAt: string;
}

export interface MusicListenerDTO {
  accountId: number;
  displayName: string;
  trackId: number;
  trackTitle: string;
}

export interface BibleReaderPresenceDTO {
  accountId: number;
  displayName: string;
  bookName: string | null;
}

export interface BibleListenerDTO {
  accountId: number;
  displayName: string;
  bookName: string;
  chapter: number;
}

export interface BookReaderPresenceDTO {
  accountId: number;
  displayName: string;
  bookTitle: string;
}

export interface MusicLyricCueDTO {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
  segments?: MusicLyricSegmentDTO[];
}

export interface MusicLyricSegmentDTO {
  startMs: number;
  endMs: number;
  text: string;
}

export interface MusicLyricsDTO {
  id: number;
  fileName: string;
  cues: MusicLyricCueDTO[];
}

export interface MusicMentionPayload {
  musicTrackId: number;
  musicTrackTitle: string;
}

export interface MusicScoreDTO {
  id: number;
  title: string;
  kind: "image" | "pdf";
  pages: MusicScorePageDTO[];
}

export interface MusicScoreLibraryEntryDTO extends MusicScoreDTO {
  trackId: number | null;
  trackTitle: string;
}

export interface MusicLyricsResourceDTO {
  id: number;
  fileName: string;
  cueCount: number;
  createdAt: string;
  uploadedByAccountId: number | null;
  uploadedByName: string | null;
}

export interface AdminBookDTO extends BookDTO {
  isPublished: boolean;
  deletedAt: string | null;
}

export interface BookDTO {
  isPublished?: boolean;
  id: number;
  title: string;
  author: string;
  language: string;
  fileName: string;
  coverName: string | null;
  fileSize: number;
  publicationRevision?: string | null;
  createdAt: string;
  progress: number | null;
}

export interface BookSaveProgressDTO {
  fraction: number;
}

export interface MusicScoreResourceDTO {
  id: number;
  title: string;
  kind: "image" | "pdf";
  pageCount: number;
  previewPageId: number | null;
  createdAt: string;
  uploadedByAccountId: number | null;
  uploadedByName: string | null;
}

export interface MusicResourcePoolDTO {
  lyrics: MusicLyricsResourceDTO[];
  scores: MusicScoreResourceDTO[];
}

export interface MusicScorePageDTO {
  id: number;
  scoreId: number;
  pageIndex: number;
  fileName: string;
  fileSize: number;
  width: number;
  height: number;
}

export interface AdminChannelDTO extends ChannelDTO {
  messageCount: number;
  createdAt: string;
  lastMessageAt?: string | null;
}

export interface AccountDTO {
  gender?: import("./stories.js").StoryGender;
  id: number;
  username: string;
  displayName: string;
  avatarPath?: string | null;
  isAdmin: boolean;
  isGuest?: boolean;
  guestExpiresAt?: string | null;
  canPinMessages: boolean;
  actorId: number;
  theme: string;
  biblePreferences: BiblePreferencesDTO;
  handwritingPreferences: HandwritingPreferencesDTO;
}

export interface AdminReceptionRoomDTO {
  id: number;
  name: string;
  ownerAccountId: number;
  ownerName: string;
  createdAt: string;
  expiresAt: string;
  memberCount: number;
  guestCount: number;
  messageCount: number;
  attachmentBytes: number;
  lastMessageAt?: string | null;
}

export interface AuthResponse {
  token: string;
  account: AccountDTO;
}

export interface DeviceSessionDTO {
  id: string;
  deviceKind: "desktop" | "mobile" | "tablet";
  deviceName: string;
  ipAddress?: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export type AdminLoginLogKind =
  | "auth_login"
  | "auth_logout"
  | "session_replaced"
  | "session_revoked"
  | "presence_join"
  | "presence_leave"
  | "music_progress"
  | "channel_view"
  | "message_sent"
  | "bible_open"
  | "bible_listen"
  | "ai_exchange";

export interface AdminLoginLogDTO {
  id: string;
  kind: AdminLoginLogKind;
  category: "session" | "music" | "usage" | "ai";
  accountId: number;
  username: string;
  displayName: string;
  deviceKind?: DeviceSessionDTO["deviceKind"] | null;
  deviceName?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  sessionId?: string | null;
  channelId?: number | null;
  channelName?: string | null;
  trackId?: number | null;
  trackTitle?: string | null;
  playbackId?: string | null;
  appVersion?: string | null;
  latestVersion?: string | null;
  isLatestVersion?: boolean | null;
  state?: string | null;
  progressMs?: number | null;
  listenedMs?: number | null;
  durationMs?: number | null;
  aiRoleUsername?: string | null;
  aiRoleName?: string | null;
  isPrivateConversation?: boolean;
  questionMessageId?: number;
  answerMessageId?: number;
  questionText?: string;
  answerText?: string;
  createdAt: string;
}

export interface VersionDTO {
  version: string;
  date: string;
  developer: string;
  notes: readonly string[];
  commit?: string | null;
  committedAt?: string | null;
  demo?: {
    available: true;
  };
  update?: {
    repoUrl: string;
    branch: string;
    restartMode?: string;
    pm2App?: string;
  };
}

export interface UpdateStatusDTO {
  state: "idle" | "running" | "complete" | "failed" | "unknown" | string;
  progress: number;
  detail: string;
  updatedAt?: string;
  log: string[];
}

export interface UpdateCommitDTO {
  sha: string;
  short: string;
  committedAt: string;
  message: string;
}

export interface UpdateCheckDTO {
  current: string;
  currentCommit: string | null;
  currentCommittedAt: string | null;
  latest: string;
  latestCommit: UpdateCommitDTO | null;
  commits: UpdateCommitDTO[];
  updateAvailable: boolean;
  repo: string;
  branch: string;
  branches: string[];
  url: string;
  restartMode?: string;
  status: UpdateStatusDTO;
}

export interface ThemePaletteDTO extends Partial<Record<ThemeSurface, string>> {
  accent: string;
  accentDark: string;
  buttonText: string;
  bg: string;
  chatBg: string;
  panel: string;
  line: string;
  text: string;
  muted: string;
  bubbleOther: string;
  bubbleOtherText: string;
  bubbleMine: string;
  bubbleMineText: string;
}

export interface ThemeDTO {
  id: string;
  name: string;
  palette: ThemePaletteDTO;
  font?: ThemeFont;
  pack?: string;
  resources?: import("./themePack.js").ThemeResources;
  wallpaper?: "package" | "shared" | "winter" | "sunny-winter" | "old-town-winter";
  snowfall?: boolean;
  snowCaps?: boolean;
}

export type AiSuggestionKind = "prayer_related_verses";
export type AiSuggestionStatus = "success" | "failed";

export interface AiSuggestionDTO {
  id: number;
  kind: AiSuggestionKind;
  status: AiSuggestionStatus;
  references: string[];
  responseText: string;
  createdByName?: string | null;
  createdAt: string;
  model?: string | null;
}

export interface BibleVerseLineDTO {
  book: string;
  chapter: number;
  verse: number;
  endVerse: number;
  reference: string;
  text: string;
}

export interface BibleLookupDTO {
  reference: string;
  normalizedReference: string;
  translation: string;
  sourceId: string;
  verses: BibleVerseLineDTO[];
}

export type SermonAnnotationKind = "highlight" | "underline";

export interface SermonAnnotation {
  verseIndex: number;
  kind: SermonAnnotationKind;
  /** 节内纯文本字符偏移；缺省表示整节 */
  start?: number;
  end?: number;
}

export type SermonQueueItemKind = "bible" | "text";

/** 讲道台添加自由文字条目的输入（标题可选，正文非空） */
export interface SermonTextInput {
  title?: string;
  content: string;
}

/** 屏内内容块：一处经文段落或一段自由文字，按序渲染（讲道台统一输入的混排单位） */
export type SermonSlideBlock =
  | { type: "passage"; reference: string; normalizedReference: string; verseStart: number; verseCount: number }
  | { type: "text"; content: string };

/** 客户端解析后的屏内块：经文块带原始出处（服务端解析经文），文字块原样保留 */
export type SermonSlideInputBlock =
  | { type: "reference"; reference: string }
  | { type: "text"; content: string };

/** 讲道台一次提交的一屏内容 */
export interface SermonSlideInput {
  blocks: SermonSlideInputBlock[];
}

/** 单张讲道幻灯片的排版；缺省值由内容类型决定。 */
export interface SermonSlideLayoutDTO {
  /** 经文连续成段；false 时每节独占一行。 */
  paragraph: boolean;
  /** 正文居中；纯文字幻灯片默认 true，经文默认 false。 */
  centered: boolean;
}

export interface SermonQueueItem {
  map?: import("./sermonMap.js").SermonMap;
  id: string;
  /** 条目类型：经文或自由文字；旧持久化数据缺省按 bible 迁移 */
  kind: SermonQueueItemKind;
  reference: string;
  normalizedReference: string;
  verses: BibleVerseLineDTO[];
  annotations: SermonAnnotation[];
  /** 文字条目标题（可选，仅 kind = "text"） */
  title?: string;
  /** 文字条目正文（仅 kind = "text"，空行分段） */
  content?: string;
  /** 屏内有序内容（多段经文/文字混排）；旧持久化数据缺省时按 verses/content 渲染 */
  blocks?: SermonSlideBlock[];
  /** 创建/热编辑时的原始输入，供讲道者按原文重编辑 */
  source?: string;
  /** 屏内同步滚动行数（非负整数，缺省 0；Shift+↑/↓ 步进） */
  scrollLines?: number;
  /** 本页独立排版；旧持久化数据缺省时按内容类型使用兼容默认值。 */
  layout?: SermonSlideLayoutDTO;
}

/** 讲道演示字体族：宋体 / 苹方 / 黑体 / 楷体（均为系统自带字体） */
export type SermonFontFamily = "songti" | "pingfang" | "heiti" | "kaiti";

export interface SermonDisplayDTO {
  fontFamily: SermonFontFamily;
  /** 观众端与讲道者演示视图共用的字体倍率（0.7–1.6），默认 1 */
  fontScale: number;
  /** 正文行距倍率（1.1–2.2），默认 1.6。 */
  lineHeight: number;
  /** 横向边距占视口宽度的百分比（0–20 整数），默认 4 */
  marginPct: number;
  /** 背景预设键或 #rrggbb 自定义色 */
  background: string;
  /** 经文与出处文字颜色；旧状态可缺省，由客户端按背景选择兼容色 */
  textColor?: string;
}

/** 演示范围：小组（发起人邀请特定账号）或集会（全站可见，需讲道授权） */
export type SermonPresentationScope = "group" | "assembly";

export interface SermonStateDTO {
  active: boolean;
  queue: SermonQueueItem[];
  currentItemId: string | null;
  /** 讲道者账号 ID 的字符串形式；讲道者本人即演示的属主 */
  presenterId: string;
  presenterName: string;
  /** 演示范围（二期起；旧持久化数据迁移时按集会处理） */
  scope: SermonPresentationScope;
  /** 全端同步的展示排版设置 */
  display: SermonDisplayDTO;
  updatedAt: string;
}

/** 讲道者保存的一套可重复载入的讲道队列。 */
export interface SermonPlanDTO {
  id: string;
  title: string;
  queue: SermonQueueItem[];
  display: SermonDisplayDTO;
  updatedAt: string;
}

/** 进行中演示用于通知卡片的只读画面快照。 */
export interface SermonPresentationPreviewDTO {
  item: SermonQueueItem | null;
  display: SermonDisplayDTO;
}

export interface SermonPresentationPreviewEvent {
  presenterId: number;
  preview: SermonPresentationPreviewDTO | null;
}

/** 演示目录条目：供观众端发现可观看的进行中演示 */
export interface SermonPresentationSummaryDTO {
  presenterId: number;
  presenterName: string;
  scope: SermonPresentationScope;
  active: boolean;
  audienceCount: number;
  /** 小组演示的受邀账号（集会演示为空数组） */
  invitedAccountIds: number[];
  /** 仅演示激活时提供，供获准观看者在进入前预览当前画面。 */
  preview: SermonPresentationPreviewDTO | null;
}

/** 邀请事件（定向推给受邀账号） */
export interface SermonInvitedEvent {
  presenterId: number;
  presenterName: string;
  scope: SermonPresentationScope;
}

/** 被主持人移出演示（定向推给被移出账号） */
export interface SermonRemovedEvent {
  presenterId: number;
  presenterName: string;
}

/** 演示结束通知（推给曾在场的账号） */
export interface SermonEndedEvent {
  presenterId: number;
  presenterName: string;
}

/** 主持人观众选择器中的账号条目 */
export interface SermonWatchAccountDTO {
  id: number;
  displayName: string;
  avatarPath: string | null;
  /** 当前是否有在线连接 */
  online: boolean;
  /** 已入座的演示讲道者账号；null 表示未观看任何演示 */
  seatedPresentation: number | null;
}

export type SermonRequestStatus = "pending" | "approved" | "rejected";

export interface SermonRequestPayloadDTO {
  note: string;
  status: SermonRequestStatus;
  decidedById?: number | null;
  decidedByName?: string | null;
  decidedAt?: string | null;
  grantedUntil?: string | null;
}

export interface SermonPresenterStatusDTO {
  canPresent: boolean;
  until: string | null;
  /** 站点管理员无需申请讲道授权。 */
  isAdmin: boolean;
}

export interface BibleChapterVerseFragmentDTO {
  verse: BibleVerseLineDTO;
  text: string;
  start: number;
  end: number;
  showVerseNumber: boolean;
}

export type BibleChapterBlockDTO =
  | { type: "heading"; level: 1 | 2; text: string }
  | { type: "parallel"; text: string }
  | { type: "description"; text: string }
  | { type: "speaker"; text: string }
  | { type: "spacing" }
  | { type: "paragraph"; style: "prose" | "poetry"; fragments: BibleChapterVerseFragmentDTO[] };

export interface BibleChapterDTO {
  bookCode: string;
  bookName: string;
  chapter: number;
  translation: string;
  sourceId: string;
  verses: BibleVerseLineDTO[];
  blocks: BibleChapterBlockDTO[];
}

export interface BibleFavoriteKeyDTO {
  bookCode: string;
  chapter: number;
  verse: number;
}

export interface BibleFavoriteDTO extends BibleFavoriteKeyDTO {
  id: number;
  color: string;
  savedAt: string;
  verseLine: BibleVerseLineDTO;
}

/** “打开的圣经”分享卡片中的单个窗格 */
export interface BibleSessionPaneDTO {
  bookCode: string;
  bookName: string;
  chapter: number;
  verseStart?: number | null;
  verseEnd?: number | null;
  /** 窗格使用的译本数据 ID；缺省为默认译本（和合本） */
  translation?: string;
}

/** “打开的圣经”分享消息 payload：记录分享者当前打开的窗格布局 */
export interface BibleSessionPayloadDTO {
  kind: "bible_session";
  translation: string;
  orientation: "columns" | "rows" | null;
  receivingIndex: number | null;
  panes: BibleSessionPaneDTO[];
  /** 分享者留言（可选） */
  description?: string;
}

export interface BibleTranslationDTO {
  /** 数据文件 ID，如 cmn-cu89s / cmncbs */
  id: string;
  /** 完整显示名，如 新标点和合本（简体） */
  name: string;
  /** 版本选择器里的短名，如 和合本 / 当代译本 */
  shortName: string;
  /** 需要展示的书末版权署名行（可选） */
  copyright?: string;
}

export interface BibleBookCatalogDTO {
  code: string;
  name: string;
  chapterCount: number;
}

export interface BibleCatalogDTO {
  translation: string;
  sourceId: string;
  oldTestament: BibleBookCatalogDTO[];
  newTestament: BibleBookCatalogDTO[];
  /** 可用的圣经译本列表；首个为默认译本 */
  translations: BibleTranslationDTO[];
}

export type BibleTextSearchMode = "phrase" | "allTerms";

export interface BibleTextMatchRangeDTO {
  start: number;
  end: number;
}

export interface BibleTextSearchItemDTO {
  verse: BibleVerseLineDTO;
  matches: BibleTextMatchRangeDTO[];
}

export interface BibleTextSearchDTO {
  query: string;
  /** 检索所用译本的显示名与数据 ID */
  translation: string;
  sourceId: string;
  mode: BibleTextSearchMode;
  terms: string[];
  total: number;
  offset: number;
  limit: number;
  items: BibleTextSearchItemDTO[];
}

export interface BibleRelatedSearchDTO {
  query: string;
  results: BibleLookupDTO[];
}

export type BibleOutputFormat = "referenceVerseLines" | "continuousText" | "referenceHeader" | "numberedVerses";
export type BibleReferenceLabelMode = "normalizedFull" | "preserveInput" | "omit";
export type BibleCombinedPassageMode = "compactEllipsis" | "groupedLines";
export type BibleQuotationStyle = "fullWidth" | "halfWidth" | "square";

export interface BibleSearchHistoryDTO {
  kind: "topic" | "text";
  query: string;
  translation: string;
  updatedAt: string;
  count: number;
}

export interface BiblePreferencesDTO {
  outputFormat: BibleOutputFormat;
  referenceLabelMode: BibleReferenceLabelMode;
  combinedPassageMode: BibleCombinedPassageMode;
  quotationStyle: BibleQuotationStyle;
  /** 账号级保存的阅读窗格快照；缺省表示从未同步 */
  workspace?: BibleWorkspaceSnapshotDTO | null;
  notesAlwaysPublic?: boolean;
  shareIncludeTranslation?: boolean;
  shareConfirm?: boolean;
  defaultSearchMode?: "topic" | "text";
  fontSize?: number;
  fullscreenMargin?: number;
  splitMargin?: number;
}

/** 阅读器窗格定位目标（节范围 + 文本匹配区间） */
export interface BibleWorkspaceTargetSnapshotDTO {
  chapter: number;
  verse: number;
  endVerse: number;
  matches: BibleTextMatchRangeDTO[];
}

export interface BibleWorkspaceScrollAnchorDTO {
  chapter: number;
  verse: number | null;
  offset: number;
}

export interface BibleWorkspaceLocationSnapshotDTO {
  book: BibleBookCatalogDTO;
  visibleChapter: number;
  targetVerse: BibleWorkspaceTargetSnapshotDTO | null;
  scrollAnchor: BibleWorkspaceScrollAnchorDTO | null;
}

export interface BibleWorkspacePaneSnapshotDTO extends BibleWorkspaceLocationSnapshotDTO {
  view?: "home" | "chapters" | "reader";
  homeSection?: "catalog" | "search" | "favorites" | "copyworks" | "notes";
  id: string;
  backStack: BibleWorkspaceLocationSnapshotDTO[];
  /** 窗格使用的译本数据 ID；缺省为默认译本（和合本） */
  translation?: string;
}

/** 账号级同步的阅读器窗格布局；不含设备本地的搜索历史 */
export interface BibleWorkspaceSnapshotDTO {
  version: 2;
  view: "home" | "chapters" | "reader";
  panes: BibleWorkspacePaneSnapshotDTO[];
  activePaneId: string | null;
  receivingPaneId: string | null;
  orientation: "columns" | "rows" | null;
  paneSizes: number[];
  updatedAt: string;
}

export interface AiRoleDTO {
  username: string;
  displayName: string;
  avatarPath?: string | null;
  enabled: boolean;
  model?: string;
  thinkingEnabled?: boolean;
  promptCommand: string;
  systemPrompt?: string;
  shortTermMemory?: string;
  midTermMemory?: string;
  longTermMemory?: string;
  channelIds?: number[];
  webSearchEnabled?: boolean;
  questionTriggerEnabled?: boolean;
  activationJudgePrompt?: string;
  activationDurationMinutes?: number;
  contextTurnLimit?: number;
  contextWindowMinutes?: number;
}

export interface AsrSettingsDTO {
  enabled: boolean;
  apiKeyConfigured: boolean;
  baseUrl: string;
  model: string;
  language: "auto" | "zh" | "en";
  provider?: "mimo" | "paraformer";
  paraformer?: {
    apiKeyConfigured: boolean;
    baseUrl: string;
    model: string;
    language: "auto" | "zh" | "en";
  };
}

export interface AiSettingsDTO {
  enabled: boolean;
  apiKeyConfigured: boolean;
  baseUrl: string;
  model: string;
  promptCommand: string;
  cardCooldownSeconds: number;
  userLimitPerMinute: number;
  maxSuccessPerMessage: number;
  whyAssistantEnabled?: boolean;
  whyAssistantWebSearchEnabled?: boolean;
  whyAssistantPromptCommand?: string;
  aiRoles?: AiRoleDTO[];
  asr?: AsrSettingsDTO;
}

export interface FlashEffectSettingsDTO {
  colors: string[];
  intervalSeconds: number;
  transitionMode: "smooth" | "step";
}

export interface ParallaxLayerDTO {
  id: string;
  name: string;
  file: string;
  speed: number;
  yOffset: number;
  heightScale: number;
}

export interface ParallaxKitDTO {
  id: string;
  name: string;
  description: string;
  credit: string;
  builtIn?: boolean;
  layers: ParallaxLayerDTO[];
}

export interface AppearanceDTO {
  readingFont?: import("./readingFont.js").ReadingFontDTO | null;
  bibleSwipeEnabled?: boolean;
  bibleSwipeProtectInteractions?: boolean;
  handwritingSettings?: HandwritingGlobalSettings;
  appTitle: string;
  appIconPath?: string | null;
  wallpaperPath?: string | null;
  wallpaperSource?: import("./wallpaper.js").WallpaperSource | null;
  wallpaperFit: "cover" | "contain" | "stretch" | "repeat" | "pan";
  wallpaperPanFocusX: number;
  wallpaperPanDirection: "left" | "right";
  wallpaperPanSpeed: number;
  parallaxKit: string;
  parallaxSpeed: number;
  parallaxKits: ParallaxKitDTO[];
  loginIconPath?: string | null;
  loginShowIcon: boolean;
  loginTitle: string;
  loginSubtitle: string;
  loginShowSubtitle: boolean;
  loginBackgroundPath?: string | null;
  loginBackgroundFit: "cover" | "contain" | "stretch" | "repeat";
  loginFormPosition: "top" | "middle" | "bottom";
  registrationEnabled: boolean;
  musicPanelFontSize: number;
  prayerBubbleMineColor: string;
  prayerBubbleOtherColor: string;
  flashEffect: FlashEffectSettingsDTO;
  winterTowerSymbol?: "cross" | "star";
  defaultTheme?: string;
  bundledThemes?: ThemeDTO[];
  customThemes: ThemeDTO[];
  rainbowOrbit?: RainbowOrbitSettings;
  composerPrompts: string[];
  composerPromptIntervalSeconds: number;
  composerPromptAppearSeconds: number;
  composerPromptDisappearSeconds: number;
  composerPromptGapSeconds: number;
}

export interface FriendProgramDTO {
  id: string;
  seriesId: string;
  seriesTitle: string;
  title: string;
  date: string;
  notes?: string;
  audioUrl: string;
  imageUrl?: string;
}

export interface FriendSeriesDTO {
  id: string;
  alias: string;
  title: string;
  description?: string;
  imageUrl?: string;
}

export interface FriendCategoryDTO {
  id: string;
  title: string;
  series: FriendSeriesDTO[];
}

export interface FriendListenerDTO {
  accountId: number;
  displayName: string;
  programId: string;
  programTitle: string;
}

export interface FriendPlaybackDTO {
  programId: string;
  seriesTitle: string;
  title: string;
  audioUrl: string;
  imageUrl?: string;
  progressMs: number;
  durationMs: number;
  playedAt: string;
}

export type EngineActionType =
  | "skip"
  | "typing_start"
  | "typing_stop"
  | "send_message"
  | "remember_user"
  | "schedule_topic";

export interface SermonReplayInfo {
  id: string;
  title: string;
  presenter: string;
  started: number;
  ended: number;
  count: number;
}

export interface SermonReplayFrame extends SermonPresentationPreviewDTO {
  at: number;
}
