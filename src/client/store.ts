import { isChangLiaoShell } from "./nativeShell";
import { syncHandwritingFont } from "./features/reading-shares/handwritingFont";
import { refreshThemeStyles } from "./features/themes/themeStyleUpdates";
import { THEME_STYLES_EVENT } from "@shared/themeStyles";
import type { WallpaperState } from "@shared/wallpaper";
import type { NotificationRead } from "@shared/notificationRead";
import { pendingNotificationReads, queueNotificationRead, completeNotificationRead, knownNotificationReads, rememberNotificationRead } from "./features/messages/notificationReadQueue";
import { defineStore } from "pinia";
import { io, type Socket } from "socket.io-client";
import { markRaw } from "vue";
import type { AccountDTO, AppearanceDTO, ChannelDTO, FavoriteNotificationDTO, LikeNotificationDTO, MessageDTO, MessageReactionsDTO, PinnedDTO, SermonEndedEvent, SermonInvitedEvent, SermonPresentationPreviewEvent, SermonRemovedEvent, SermonStateDTO } from "@shared/types";
import type { StoryActivityDTO, StoryNotificationDTO } from "@shared/stories";
import { api, clearToken, getToken, setToken } from "./api";
import {
  applySermonDirectory,
  applySermonEnded,
  applySermonInvited,
  applySermonPreview,
  applySermonRemoved,
  applySermonRequestDecision,
  applySermonState,
  refreshSermonDirectory,
  releaseSermonAudienceSeat,
  resetSermonState,
  setSermonOwnAccountId
} from "./features/sermon/useSermon";
import { DEFAULT_PARALLAX_KITS } from "@shared/parallax";
import { DEFAULT_COMPOSER_PROMPTS, DEFAULT_COMPOSER_PROMPT_APPEAR, DEFAULT_COMPOSER_PROMPT_DISAPPEAR, DEFAULT_COMPOSER_PROMPT_GAP, DEFAULT_COMPOSER_PROMPT_INTERVAL } from "@shared/composerPrompts";
import { UNREAD_COUNT_CAP, isOwnMessage, loadUnreadState, noteUnreadIncoming, recordChannelRead, saveUnreadState } from "./unread";
import { clearPersistedWindows, lastMsgwinAccount, loadPersistedWindow, readAppPreview, persistWindowThrottled, rememberMsgwinAccount } from "./messageWindowCache";
import {
  beginMessageWindowRequest,
  invalidateMessageWindowKind,
  invalidateMessageWindowRequests,
  isMessageWindowRequestCurrent,
  type MessageWindowRequestTicket
} from "./messageWindowRequests";
import { mergeChannelUpdate, mergeMessageUpdate } from "./messageUpdates";
import { noteChannelMessage, orderChannels } from "./channelOrdering";
import { handwritingPlaybackRegistry } from "./features/handwriting/handwritingPlaybackRegistry";
import { HANDWRITING_DEFAULT_GLOBAL_SETTINGS } from "@shared/handwriting";

type TypingState = Record<string, { displayName: string; timer: number }>;
type MemberRow = {
  id: number;
  accountId?: number;
  kind: string;
  username?: string;
  displayName: string;
  avatarPath?: string | null;
  role?: string;
  membershipRole?: string | null;
  isSiteAdmin?: boolean;
};
type MessageWindowCache = {
  messages: MessageDTO[];
  hasOlder: boolean;
  hasNewer: boolean;
  prefetchedOlder: MessageDTO[];
};
type ChannelReadSync = { channelId: number; lastReadMessageId: number; unreadCount: number };
type ReactionNotificationChanges = { likes: Set<number>; favorites: Set<number> };
const MESSAGE_PAGE_SIZE = 80;
const MESSAGE_WINDOW_LIMIT = 480;
const MESSAGE_CACHE_KEY_LIMIT = 24;

// Resolves when the post-identity channel data (channels, messages, members,
// like-notifications) finishes loading in the background. bootstrap() only
// waits for appearance + identity so the chat shell can render cached
// messages after a single round trip; callers that need channels (deep links)
// await this via whenChannelsReady().
let channelsReadyPromise: Promise<void> | null = null;

// Realtime channel events and the matching HTTP mutation response can arrive
// together. Share their revalidation so weak connections do not fetch the
// same channel list and current message window several times in parallel.
let channelLoadPromise: Promise<void> | null = null;

// Bootstrap and reconnect start the current page alongside channel revalidation.
// Keep even a completed page until the list can confirm its view and ticket.
type EarlyMessagePage = { view: string; ticket: MessageWindowRequestTicket; ready: Promise<void> };
let earlyMessagePage: EarlyMessagePage | null = null;

// Socket removals/updates landing while a first-page request is in flight are
// newer than the HTTP snapshot; the latest loadMessages() owns this tracker and
// folds it into its commit so stale snapshots cannot resurrect or revert them.
let activeInitialLoadMutations: { removed: Set<number>; updated: Map<number, MessageDTO> } | null = null;

function loadInitialPersistedWindow(): { accountId: number; messages: MessageDTO[]; hasOlder: boolean } | null {
  try {
    if (!getToken()) return null;
    const accountId = lastMsgwinAccount();
    const channelId = Number(localStorage.getItem("team-chat-current-channel") || 0);
    if (!accountId || !channelId) return null;
    const savedView = localStorage.getItem("team-chat-message-view");
    const view = savedView === "prayers" || savedView === "grace" ? savedView : "chat";
    const persisted = loadPersistedWindow(accountId, `${channelId}:${view}`);
    if (!persisted?.messages.length) return null;
    return { accountId, messages: persisted.messages, hasOlder: persisted.hasOlder };
  } catch {
    return null;
  }
}
const defaultAppearance: AppearanceDTO = {
  bibleSwipeEnabled: true,
  bibleSwipeProtectInteractions: true,
  handwritingSettings: HANDWRITING_DEFAULT_GLOBAL_SETTINGS,
  appTitle: "Team Chat",
  appIconPath: null,
  wallpaperPath: null,
  wallpaperFit: "cover",
  wallpaperPanFocusX: 0.5,
  wallpaperPanDirection: "left",
  wallpaperPanSpeed: 0.18,
  parallaxKit: "none",
  parallaxSpeed: 1,
  parallaxKits: DEFAULT_PARALLAX_KITS.map((kit) => ({ ...kit, layers: kit.layers.map((layer) => ({ ...layer })) })),
  loginIconPath: null,
  loginShowIcon: true,
  loginTitle: "Team Chat",
  loginSubtitle: "轻快、稳定的团队聊天。",
  loginShowSubtitle: true,
  loginBackgroundPath: null,
  loginBackgroundFit: "cover",
  loginFormPosition: "middle",
  registrationEnabled: false,
  musicPanelFontSize: 20,
  prayerBubbleMineColor: "#f0fbf1",
  prayerBubbleOtherColor: "#fffaf0",
  flashEffect: {
    colors: ["#fff176", "#ef4444", "#60a5fa", "#6d28d9", "#34d399", "#111827"],
    intervalSeconds: 0.4,
    transitionMode: "smooth"
  },
  customThemes: [],
  composerPrompts: [...DEFAULT_COMPOSER_PROMPTS],
  composerPromptIntervalSeconds: DEFAULT_COMPOSER_PROMPT_INTERVAL,
  composerPromptAppearSeconds: DEFAULT_COMPOSER_PROMPT_APPEAR,
  composerPromptDisappearSeconds: DEFAULT_COMPOSER_PROMPT_DISAPPEAR,
  composerPromptGapSeconds: DEFAULT_COMPOSER_PROMPT_GAP
};

export const useChatStore = defineStore("chat", {
  state: () => {
    const hydrated = loadInitialPersistedWindow();
    return {
    account: null as AccountDTO | null,
    appearance: { ...defaultAppearance } as AppearanceDTO,
    wallpaper: null as WallpaperState | null,
    wallpaperError: "",
    wallpaperRequest: 0,
    channels: [] as ChannelDTO[],
    currentChannelId: Number(localStorage.getItem("team-chat-current-channel") || 0),
    prayerOnly: localStorage.getItem("team-chat-message-view") === "prayers",
    graceOnly: localStorage.getItem("team-chat-message-view") === "grace",
    previousChannelId: 0,
    messages: (hydrated ? [...hydrated.messages] : []) as MessageDTO[],
    messageCache: {} as Record<string, MessageWindowCache>,
    messageCacheOrder: [] as string[],
    hasOlderMessages: hydrated?.hasOlder ?? false,
    hasNewerMessages: false,
    prefetchedOlderMessages: [] as MessageDTO[],
    loadingInitialMessages: false,
    loadingOlderMessages: false,
    loadingNewerMessages: false,
    prefetchingOlderMessages: false,
    messageLoadError: "",
    oldestMessageReached: false,
    members: [] as MemberRow[],
    memberListRequest: 0,
    pinned: null as PinnedDTO | null,
    dismissedPins: {} as Record<number, Pick<PinnedDTO, "id" | "version">>,
    online: [] as Array<{ accountId: number; actorId: number; displayName: string; avatarPath?: string | null }>,
    typing: {} as TypingState,
    lastIncomingMessage: null as MessageDTO | null,
    unreadCounts: {} as Record<number, number>,
    unreadLastRead: {} as Record<number, number>,
    unreadAccountId: 0,
    unreadSeeded: false,
    acknowledgedMentionIds: [] as number[],
    readNotificationKeys: [] as string[],
    notificationReadError: "",
    notificationReadsReady: false,
    reactionNotificationChanges: null as ReactionNotificationChanges | null,
    likeNotifications: [] as LikeNotificationDTO[],
    favoriteNotifications: [] as FavoriteNotificationDTO[],
    storyActivity: { hasUnreadStories: false, notifications: [] } as StoryActivityDTO,
    socket: null as Socket | null,
    connectionState: "offline" as "offline" | "connecting" | "connected",
    loading: false,
    hydratedPersistedAccountId: hydrated?.accountId ?? 0
    };
  },
  getters: {
    currentChannel(state) {
      return state.channels.find((ch) => ch.id === state.currentChannelId) || state.channels[0] || null;
    },
    aiChannel(state) {
      return state.channels.find((ch) => ch.kind === "aiLounge") || null;
    },
    defaultChannel(state) {
      return state.channels.find((ch) => ch.isDefault) || null;
    }
  },
  actions: {
    messageCacheKey(channelId?: number, prayerOnly?: boolean, graceOnly?: boolean) {
      const id = channelId ?? this.currentChannelId;
      const prayers = prayerOnly ?? this.prayerOnly;
      const grace = graceOnly ?? this.graceOnly;
      return `${id}:${prayers ? "prayers" : grace ? "grace" : "chat"}`;
    },
    restoreCachedMessages(channelId?: number, prayerOnly?: boolean, graceOnly?: boolean) {
      const cached = this.messageCache[this.messageCacheKey(channelId, prayerOnly, graceOnly)];
      // Windows parked mid-history would flash stale content before the latest
      // page replaces them; only restore windows anchored at the newest message.
      const usable = cached && !cached.hasNewer ? cached : null;
      this.messages = usable ? [...usable.messages] : [];
      this.hasOlderMessages = usable?.hasOlder || false;
      this.hasNewerMessages = false;
      this.prefetchedOlderMessages = usable ? [...usable.prefetchedOlder] : [];
      this.loadingInitialMessages = false;
      this.loadingOlderMessages = false;
      this.loadingNewerMessages = false;
      this.prefetchingOlderMessages = false;
      this.messageLoadError = "";
      this.oldestMessageReached = false;
    },
    cacheCurrentMessages() {
      if (!this.currentChannelId) return;
      const key = this.messageCacheKey();
      this.messageCache[key] = {
        messages: [...this.messages],
        hasOlder: this.hasOlderMessages,
        hasNewer: this.hasNewerMessages,
        prefetchedOlder: [...this.prefetchedOlderMessages]
      };
      this.messageCacheOrder = [key, ...this.messageCacheOrder.filter((item) => item !== key)].slice(0, MESSAGE_CACHE_KEY_LIMIT);
      for (const staleKey of Object.keys(this.messageCache)) {
        if (!this.messageCacheOrder.includes(staleKey)) delete this.messageCache[staleKey];
      }
      if (this.account && !this.hasNewerMessages) persistWindowThrottled(this.account.id, key, this.messages, this.hasOlderMessages);
    },
    resetMessageWindow() {
      // Wiping the window (logout, account switch, losing the channel) revokes
      // every in-flight message request.
      invalidateMessageWindowRequests();
      this.messages = [];
      this.hasOlderMessages = false;
      this.hasNewerMessages = false;
      this.prefetchedOlderMessages = [];
      this.loading = false;
      this.loadingInitialMessages = false;
      this.loadingOlderMessages = false;
      this.loadingNewerMessages = false;
      this.prefetchingOlderMessages = false;
      this.messageLoadError = "";
      this.oldestMessageReached = false;
    },
    dedupeMessages(messages: MessageDTO[]) {
      const seen = new Set<number>();
      const rows: MessageDTO[] = [];
      for (const message of messages) {
        if (seen.has(message.id)) {
          const index = rows.findIndex((row) => row.id === message.id);
          if (index >= 0) rows.splice(index, 1, message);
          continue;
        }
        seen.add(message.id);
        rows.push(message);
      }
      return rows;
    },
    trimMessageWindow(preferKeep: "older" | "newer" = "newer") {
      if (this.messages.length <= MESSAGE_WINDOW_LIMIT) return;
      const extra = this.messages.length - MESSAGE_WINDOW_LIMIT;
      if (preferKeep === "older") {
        this.messages.splice(MESSAGE_WINDOW_LIMIT, extra);
        this.hasNewerMessages = true;
      } else {
        this.messages.splice(0, extra);
        this.hasOlderMessages = true;
        this.prefetchedOlderMessages = [];
      }
    },
    updateMessageWindowFlagsFromRows(rows: MessageDTO[], direction: "older" | "newer" | "initial") {
      if (direction === "older") {
        this.hasOlderMessages = rows.length >= MESSAGE_PAGE_SIZE;
        if (!this.hasOlderMessages) this.oldestMessageReached = true;
      }
      if (direction === "newer") this.hasNewerMessages = rows.length >= MESSAGE_PAGE_SIZE;
      if (direction === "initial") {
        this.hasOlderMessages = rows.length >= MESSAGE_PAGE_SIZE;
        this.hasNewerMessages = false;
        this.oldestMessageReached = rows.length < MESSAGE_PAGE_SIZE;
      }
    },
    messageQuery(channelId: number, prayerOnly: boolean, graceOnly: boolean, params: Record<string, number | string> = {}) {
      const query = new URLSearchParams({ channelId: String(channelId), limit: String(MESSAGE_PAGE_SIZE) });
      if (prayerOnly) query.set("prayers", "1");
      if (graceOnly) query.set("grace", "1");
      for (const [key, value] of Object.entries(params)) query.set(key, String(value));
      return `/api/messages?${query.toString()}`;
    },
    // A request may commit only while its ticket is current (session/view epoch
    // plus per-kind sequence) and the view identity it captured still matches.
    isMessageWindowTicketCurrent(ticket: MessageWindowRequestTicket, channelId: number, prayerOnly: boolean, graceOnly: boolean) {
      return isMessageWindowRequestCurrent(ticket) && this.currentChannelId === channelId && this.prayerOnly === prayerOnly && this.graceOnly === graceOnly;
    },
    startEarlyMessagePage() {
      if (!this.currentChannelId) return;
      const ticket = beginMessageWindowRequest("initial");
      earlyMessagePage = {
        view: this.messageCacheKey(), ticket,
        // loadMessages exposes a failed request via messageLoadError.
        ready: this.loadMessages(ticket).catch(() => undefined)
      };
      return earlyMessagePage.ready;
    },
    async bootstrap() {
      const tasks: Promise<unknown>[] = [this.loadAppearance()];
      if (getToken()) {
        // The first message page needs only the persisted channel and token,
        // so it starts now instead of waiting for identity and channels.
        // Failures already surface through messageLoadError.
        this.startEarlyMessagePage();
        tasks.push(this.refreshCurrentAccount().then((ok) => { if (ok) this.connectSocket(); }));
      }
      await Promise.all(tasks);
    },
    whenChannelsReady() {
      return channelsReadyPromise ?? Promise.resolve();
    },
    async refreshCurrentAccount(preferredChannelId?: number) {
      if (!getToken()) return false;
      try {
        const channelId = preferredChannelId ?? this.currentChannelId;
        const me = await api<{ account: AccountDTO; token?: string }>("/api/auth/me");
        if (me.token) setToken(me.token);
        if (this.account?.id !== me.account.id) {
          this.dismissedPins = {};
          this.wallpaper = null;
          this.wallpaperRequest++;
          this.acknowledgedMentionIds = [];
          this.readNotificationKeys = [];
          this.notificationReadError = "";
          this.notificationReadsReady = false;
          this.reactionNotificationChanges = null;
        }
        this.account = me.account;
        void this.loadWallpaper();
        if (this.hydratedPersistedAccountId && this.hydratedPersistedAccountId !== me.account.id) {
          this.resetMessageWindow();
          // bootstrap() fired the first page before identity was known; if it
          // already landed, the reset above wiped it, so fetch it again.
          if (earlyMessagePage) this.startEarlyMessagePage();
        }
        this.hydratedPersistedAccountId = 0;
        rememberMsgwinAccount(me.account.id);
        this.initUnreadForAccount();
        channelsReadyPromise = Promise.all([this.loadLikeNotifications(), this.loadChannels(channelId)])
          .then(() => {
            void this.seedUnreadCounts();
          })
          .catch((error: unknown) => {
            // Channel data revalidates in the background after the identity
            // phase; a failure here surfaces inline instead of replacing the
            // already-rendered cached messages with a full-screen error.
            this.messageLoadError = error instanceof Error ? error.message : "频道加载失败";
          });
        return true;
      } catch (error) {
        const status = error instanceof Error && "status" in error ? error.status : null;
        if (isChangLiaoShell() && status !== 401 && status !== 403) {
          this.messageLoadError = "连接暂时中断，请在畅聊吧设置中重新连接";
          return false;
        }
        await this.logout(false);
        return false;
      }
    },
    async afterLogin(account: AccountDTO) {
      invalidateMessageWindowRequests();
      if (this.account?.id && this.account.id !== account.id) handwritingPlaybackRegistry.clearAccount(this.account.id);
      this.acknowledgedMentionIds = [];
      this.readNotificationKeys = [];
      this.notificationReadError = "";
      this.notificationReadsReady = false;
      this.reactionNotificationChanges = null;
      if (this.account?.id !== account.id) {
        this.dismissedPins = {};
        this.wallpaper = null;
        this.wallpaperRequest++;
      }
      this.account = account;
      rememberMsgwinAccount(account.id);
      this.initUnreadForAccount();
      await Promise.all([this.loadWallpaper(), this.loadLikeNotifications(), this.loadStoryActivity(), this.loadChannels()]);
      void this.seedUnreadCounts();
      this.connectSocket();
    },
    async logout(revoke = true) {
      if (revoke && getToken()) await api("/api/auth/logout", { method: "POST", body: JSON.stringify({}) }).catch(() => undefined);
      if (this.account?.id) handwritingPlaybackRegistry.clearAccount(this.account.id);
      clearPersistedWindows(this.account?.id || lastMsgwinAccount());
      rememberMsgwinAccount(0);
      this.socket?.disconnect();
      this.socket = null;
      this.connectionState = "offline";
      this.account = null;
      this.dismissedPins = {};
      this.memberListRequest++;
      this.wallpaper = null;
      this.wallpaperRequest++;
      this.acknowledgedMentionIds = [];
      this.readNotificationKeys = [];
      this.notificationReadError = "";
      this.notificationReadsReady = false;
      this.reactionNotificationChanges = null;
      resetSermonState();
      this.likeNotifications = [];
      this.favoriteNotifications = [];
      this.storyActivity = { hasUnreadStories: false, notifications: [] };
      this.unreadCounts = {};
      this.unreadLastRead = {};
      this.unreadAccountId = 0;
      this.unreadSeeded = false;
      this.hydratedPersistedAccountId = 0;
      earlyMessagePage = null;
      channelLoadPromise = null;
      this.resetMessageWindow();
      this.messageCache = {};
      this.messageCacheOrder = [];
      clearToken();
    },
    async loadWallpaper() {
      const accountId = this.account?.id;
      if (!accountId) return;
      const request = ++this.wallpaperRequest;
      try {
        const state = await api<WallpaperState>("/api/wallpapers");
        if (this.account?.id === accountId && request === this.wallpaperRequest) { this.wallpaper = state; this.wallpaperError = ""; }
      } catch (error) {
        if (this.account?.id === accountId && request === this.wallpaperRequest) this.wallpaperError = error instanceof Error ? error.message : "壁纸加载失败";
      }
    },
    async loadAppearance() {
      this.appearance = await api<AppearanceDTO>("/api/settings/appearance").catch(() => ({ ...defaultAppearance }));
      void syncHandwritingFont(this.appearance.readingFont);
    },
    applyNotificationRead(read: NotificationRead) {
      rememberNotificationRead(this.account?.id || 0, read);
      const key = `${read.kind}:${read.id}`;
      if (!this.readNotificationKeys.includes(key)) this.readNotificationKeys.push(key);
      if (read.kind === "mention" && !this.acknowledgedMentionIds.includes(read.id)) this.acknowledgedMentionIds.push(read.id);
      if (read.kind === "like") this.likeNotifications = this.likeNotifications.filter((row) => row.id !== read.id);
      if (read.kind === "favorite") this.favoriteNotifications = this.favoriteNotifications.filter((row) => row.id !== read.id);
    },
    async acknowledgeNotification(read: NotificationRead) {
      const accountId = this.account?.id || 0;
      queueNotificationRead(accountId, read);
      this.applyNotificationRead(read);
      await this.syncNotificationReads(accountId, [read]);
    },
    async syncNotificationReads(accountId: number, reads: NotificationRead[]) {
      try {
        const mentions = reads.filter((read) => read.kind === "mention");
        for (let offset = 0; offset < mentions.length; offset += 500) {
          if ((this.account?.id || 0) !== accountId) return;
          const batch = mentions.slice(offset, offset + 500);
          await api("/api/notifications/mentions/read", { method: "PATCH", body: JSON.stringify({ ids: batch.map((read) => read.id) }) });
          for (const read of batch) completeNotificationRead(accountId, read);
        }
        for (const read of reads.filter((read) => read.kind !== "mention")) {
          if ((this.account?.id || 0) !== accountId) return;
          try {
            await api(`/api/${read.kind}-notifications/${read.id}/dismiss`, { method: "PATCH", body: JSON.stringify({}) });
          } catch (error) {
            // A removed reaction has no remaining reminder. Retire its old
            // queued read so it cannot block later acknowledgements.
            if (!(error instanceof Error) || error.message !== "提醒不存在") throw error;
          }
          completeNotificationRead(accountId, read);
        }
        if (this.account?.id === accountId && !pendingNotificationReads(accountId).length) this.notificationReadError = "";
      } catch (error) {
        if (this.account?.id === accountId) this.notificationReadError = "已读同步失败，连接恢复后会重试";
        throw error;
      }
    },
    async loadLikeNotifications() {
      const accountId = this.account?.id || 0;
      if (accountId) {
        for (const read of knownNotificationReads(accountId)) this.applyNotificationRead(read);
        // Import the old browser-only @ acknowledgements once, without losing
        // their history when the user upgrades or changes devices.
        try {
          const legacy: unknown = JSON.parse(localStorage.getItem(`team-chat-mention-acknowledged-${accountId}`) || "[]");
          if (Array.isArray(legacy)) for (const id of legacy) {
            if (Number.isSafeInteger(id) && id > 0) queueNotificationRead(accountId, { kind: "mention", id });
          }
          localStorage.removeItem(`team-chat-mention-acknowledged-${accountId}`);
        } catch { /* Malformed legacy storage has no usable acknowledgement. */ }
        const pending = pendingNotificationReads(accountId);
        for (const read of pending) this.applyNotificationRead(read);
        // A failed write remains in durable storage for the next reconnect.
        await this.syncNotificationReads(accountId, pending).catch(() => { /* Error is exposed above; pending writes remain durable. */ });
      }
      if ((this.account?.id || 0) !== accountId) return;
      const changes = markRaw({ likes: new Set<number>(), favorites: new Set<number>() });
      this.reactionNotificationChanges = changes;
      const [result, mentions] = await Promise.all([
        api<{ notifications: LikeNotificationDTO[]; favoriteNotifications?: FavoriteNotificationDTO[] }>("/api/like-notifications").catch(() => null),
        accountId ? api<{ ids: number[] }>("/api/notifications/mentions/read").catch(() => null) : null
      ]);
      if ((this.account?.id || 0) !== accountId) return;
      for (const id of mentions?.ids || []) this.applyNotificationRead({ kind: "mention", id });
      if (mentions) this.notificationReadsReady = true;
      if (this.reactionNotificationChanges !== changes) return;
      this.reactionNotificationChanges = null;
      if (result) {
        // Realtime events that arrived during this request take precedence over
        // the older snapshot, including removed favorites absent from the live list.
        this.likeNotifications = [
          ...this.likeNotifications.filter((row) => changes.likes.has(row.id)),
          ...result.notifications.filter((row) => !changes.likes.has(row.id))
        ].filter((row) => !this.readNotificationKeys.includes(`like:${row.id}`)).slice(0, 20);
        this.favoriteNotifications = [
          ...this.favoriteNotifications.filter((row) => changes.favorites.has(row.id)),
          ...(result.favoriteNotifications || []).filter((row) => !changes.favorites.has(row.id))
        ].filter((row) => !this.readNotificationKeys.includes(`favorite:${row.id}`)).slice(0, 20);
      }
    },
    async loadStoryActivity() {
      this.storyActivity = await api<StoryActivityDTO>("/api/stories/activity").catch(() => ({ hasUnreadStories: false, notifications: [] }));
    },
    applyStoryActivity(activity: StoryActivityDTO) {
      this.storyActivity = activity;
    },
    initUnreadForAccount() {
      if (!this.account || this.unreadAccountId === this.account.id) return;
      const state = loadUnreadState(this.account.id);
      this.unreadAccountId = this.account.id;
      this.unreadLastRead = state.lastRead;
      this.unreadCounts = state.counts;
      this.unreadSeeded = false;
    },
    persistUnreadState() {
      if (!this.unreadAccountId) return;
      saveUnreadState(this.unreadAccountId, { lastRead: this.unreadLastRead, counts: this.unreadCounts });
    },
    noteUnreadMessage(message: MessageDTO) {
      const channel = this.channels.find((ch) => ch.id === message.channelId);
      this.channels = noteChannelMessage(this.channels, message.channelId, message.id);
      if (channel && message.type === "grace") channel.hasGraceItems = true;
      const current = message.channelId === this.currentChannelId && !this.prayerOnly && !this.graceOnly;
      noteUnreadIncoming(
        { lastRead: this.unreadLastRead, counts: this.unreadCounts },
        {
          channelId: message.channelId,
          messageId: message.id,
          own: isOwnMessage(message.sender, this.account),
          current,
          chatCapable: channel ? channel.kind !== "music" : true
        }
      );
      this.persistUnreadState();
      if (current) void this.syncChannelRead(message.channelId, message.id);
    },
    applyChannelRead(event: ChannelReadSync) {
      const currentPosition = this.unreadLastRead[event.channelId] ?? 0;
      if (event.lastReadMessageId < currentPosition) return;
      this.unreadLastRead[event.channelId] = event.lastReadMessageId;
      this.unreadCounts[event.channelId] = Math.min(Math.max(0, Math.floor(event.unreadCount) || 0), UNREAD_COUNT_CAP);
      this.persistUnreadState();
    },
    async syncChannelRead(channelId: number, lastReadMessageId: number) {
      if (!Number.isInteger(channelId) || channelId <= 0 || !Number.isInteger(lastReadMessageId) || lastReadMessageId <= 0) return;
      try {
        const result = await api<ChannelReadSync>(`/api/channels/${channelId}/read`, {
          method: "PUT",
          body: JSON.stringify({ lastReadMessageId })
        });
        if (Number.isInteger(result.channelId) && Number.isInteger(result.lastReadMessageId) && Number.isFinite(result.unreadCount)) {
          this.applyChannelRead(result);
        }
      } catch {
        // Local persistence remains the offline fallback; the next seed merges
        // this position into the account-level server state.
      }
    },
    markChannelRead(channelId?: number) {
      const id = channelId ?? this.currentChannelId;
      if (!id) return;
      const channel = this.channels.find((ch) => ch.id === id);
      const newestLoaded = id === this.currentChannelId ? this.messages.reduce((max, message) => Math.max(max, message.id), 0) : 0;
      const lastReadMessageId = Math.max(channel?.lastMessageId ?? 0, newestLoaded);
      recordChannelRead({ lastRead: this.unreadLastRead, counts: this.unreadCounts }, id, lastReadMessageId);
      this.persistUnreadState();
      void this.syncChannelRead(id, lastReadMessageId);
    },
    async seedUnreadCounts() {
      if (this.unreadSeeded || !this.account) return;
      this.unreadSeeded = true;
      const chatChannels = this.channels.filter((channel) => channel.kind !== "music");
      const latestAtStart = new Map(chatChannels.map((channel) => [channel.id, channel.lastMessageId ?? 0]));
      const readAtStart = new Map(chatChannels.map((channel) => [channel.id, this.unreadLastRead[channel.id]]));
      const localHints = Object.fromEntries(
        chatChannels
          .filter((channel) => this.unreadLastRead[channel.id] !== undefined)
          .map((channel) => [channel.id, this.unreadLastRead[channel.id]])
      );
      try {
        const result = await api<{ counts: Record<string, number>; lastRead: Record<string, number> }>(
          `/api/messages/unread-counts?lastRead=${encodeURIComponent(JSON.stringify(localHints))}`
        );
        const serverPositions = result.lastRead || {};
        let needsResync = false;
        for (const channel of chatChannels) {
          const currentChannel = this.channels.find((row) => row.id === channel.id);
          if ((currentChannel?.lastMessageId ?? 0) > (latestAtStart.get(channel.id) ?? 0) || this.unreadLastRead[channel.id] !== readAtStart.get(channel.id)) {
            needsResync = true;
            continue;
          }
          this.unreadCounts[channel.id] = Math.min(Math.max(0, Math.floor(Number(result.counts[channel.id])) || 0), UNREAD_COUNT_CAP);
          const position = Math.floor(Number(serverPositions[channel.id]));
          if (Number.isFinite(position) && position >= 0) this.unreadLastRead[channel.id] = position;
        }
        this.persistUnreadState();
        if (needsResync) {
          this.unreadSeeded = false;
          void this.seedUnreadCounts();
        }
      } catch {
        this.unreadSeeded = false;
      }
    },
    updateMessageReactions(messageId: number, reactions: Partial<MessageReactionsDTO>) {
      const message = this.messages.find((row) => row.id === messageId);
      if (message) message.reactions = { ...(message.reactions || { likeCount: 0, likedBy: [], favoriteCount: 0, currentUserLiked: false, currentUserFavorited: false }), ...reactions };
      if (this.pinned?.message?.id === messageId) {
        this.pinned.message.reactions = { ...(this.pinned.message.reactions || { likeCount: 0, likedBy: [], favoriteCount: 0, currentUserLiked: false, currentUserFavorited: false }), ...reactions };
      }
      this.cacheCurrentMessages();
    },
    async dismissCurrentPin() {
      const channelId = this.currentChannelId;
      const pinned = this.pinned;
      if (!channelId || !pinned) return;
      const { id, version } = pinned;
      this.dismissedPins[channelId] = { id, version };
      pinned.dismissed = true;
      await api(`/api/channels/${channelId}/pinned/dismiss`, {
        method: "POST",
        body: JSON.stringify({ pinnedId: id, version })
      });
    },
    async loadChannels(preferredChannelId = 0) {
      if (channelLoadPromise) return channelLoadPromise;
      const currentLoad = api<{ channels: ChannelDTO[] }>("/api/channels").then(async result => {
        if (channelLoadPromise !== currentLoad) return;
        this.channels = orderChannels(result.channels.filter(Boolean));
        for (const channel of this.channels) {
          const pin = channel.pinned;
          const dismissed = this.dismissedPins[channel.id];
          // A request started before the tap can still return the unread version.
          if (pin && dismissed?.id === pin.id && dismissed.version === pin.version) pin.dismissed = true;
        }
        const restoredChannelId = this.currentChannelId;
        const candidates = [this.currentChannelId, preferredChannelId, this.previousChannelId];
        const nextChannelId = candidates.find((id) => id && this.channels.some((ch) => ch.id === id)) || this.channels[0]?.id || 0;
        if (nextChannelId !== restoredChannelId) invalidateMessageWindowRequests();
        this.currentChannelId = nextChannelId;
        if (nextChannelId && nextChannelId !== restoredChannelId) this.restoreCachedMessages(nextChannelId);
        // The early message page may already have committed before the channel
        // list landed and cleared the pinned notice; re-derive it here. This
        // block runs synchronously with the channel assignment, so a channel
        // switch mid-load cannot interleave.
        this.pinned = this.channels.find((ch) => ch.id === nextChannelId)?.pinned || null;
        if (this.currentChannelId) {
          localStorage.setItem("team-chat-current-channel", String(this.currentChannelId));
          const early = earlyMessagePage;
          earlyMessagePage = null;
          const messagesReady = early && early.view === this.messageCacheKey() && isMessageWindowRequestCurrent(early.ticket)
            ? early.ready : this.loadMessages();
          await Promise.all([messagesReady, this.loadMembers()]);
        } else {
          earlyMessagePage = null;
          localStorage.removeItem("team-chat-current-channel");
          this.resetMessageWindow();
          this.members = [];
          this.pinned = null;
        }
      });
      channelLoadPromise = currentLoad;
      try {
        await currentLoad;
      } finally {
        if (channelLoadPromise === currentLoad) {
          channelLoadPromise = null;
          earlyMessagePage = null;
        }
      }
    },
    async switchChannel(id: number) {
      if (this.currentChannelId === id && !this.prayerOnly && !this.graceOnly) return;
      invalidateMessageWindowRequests();
      this.cacheCurrentMessages();
      this.previousChannelId = this.currentChannelId;
      this.currentChannelId = id;
      this.prayerOnly = false;
      this.graceOnly = false;
      localStorage.setItem("team-chat-message-view", "chat");
      localStorage.setItem("team-chat-current-channel", String(id));
      this.restoreCachedMessages(id, false, false);
      this.pinned = this.channels.find((ch) => ch.id === id)?.pinned || null;
      this.socket?.emit("channel:join", { channelId: id });
      await Promise.all([this.loadMessages(), this.loadMembers()]);
    },
    async switchPrayerView(id: number) {
      invalidateMessageWindowRequests();
      this.cacheCurrentMessages();
      if (this.currentChannelId !== id) {
        this.previousChannelId = this.currentChannelId;
        this.currentChannelId = id;
        localStorage.setItem("team-chat-current-channel", String(id));
        this.socket?.emit("channel:join", { channelId: id });
      }
      this.prayerOnly = true;
      this.graceOnly = false;
      localStorage.setItem("team-chat-message-view", "prayers");
      this.restoreCachedMessages(id, true, false);
      this.pinned = this.channels.find((ch) => ch.id === id)?.pinned || null;
      await this.loadMessages();
      await this.loadMembers();
    },
    async switchGraceView(id: number) {
      invalidateMessageWindowRequests();
      this.cacheCurrentMessages();
      if (this.currentChannelId !== id) {
        this.previousChannelId = this.currentChannelId;
        this.currentChannelId = id;
        localStorage.setItem("team-chat-current-channel", String(id));
        this.socket?.emit("channel:join", { channelId: id });
      }
      this.prayerOnly = false;
      this.graceOnly = true;
      localStorage.setItem("team-chat-message-view", "grace");
      this.restoreCachedMessages(id, false, true);
      this.pinned = this.channels.find((ch) => ch.id === id)?.pinned || null;
      await this.loadMessages();
      await this.loadMembers();
    },
    async switchChatView() {
      if (!this.prayerOnly && !this.graceOnly) return;
      invalidateMessageWindowRequests();
      this.cacheCurrentMessages();
      this.prayerOnly = false;
      this.graceOnly = false;
      localStorage.setItem("team-chat-message-view", "chat");
      this.restoreCachedMessages(this.currentChannelId, false, false);
      await this.loadMessages();
    },
    async loadMessages(earlyTicket?: MessageWindowRequestTicket) {
      if (!this.currentChannelId) return;
      const channelId = this.currentChannelId;
      const prayerOnly = this.prayerOnly;
      const graceOnly = this.graceOnly;
      const ticket = earlyTicket ?? beginMessageWindowRequest("initial");
      const messageIdsBeforeLoad = new Set(this.messages.map((message) => message.id));
      const inFlightMutations = { removed: new Set<number>(), updated: new Map<number, MessageDTO>() };
      activeInitialLoadMutations = inFlightMutations;
      this.loading = true;
      this.loadingInitialMessages = true;
      this.messageLoadError = "";
      const owner = this.account?.id;
      if (isChangLiaoShell() && owner && !this.messages.length && this.channels.some(row => row.id === channelId)) {
        void readAppPreview(owner, this.messageCacheKey()).then(preview => {
          if (!preview || activeInitialLoadMutations !== inFlightMutations || this.messages.length ||
              this.account?.id !== owner || !this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) return;
          const rows = preview.messages.filter(message => !inFlightMutations.removed.has(message.id));
          for (const row of rows) messageIdsBeforeLoad.add(row.id);
          this.messages = rows.map(row => inFlightMutations.updated.get(row.id) ?? row);
          this.hasOlderMessages = preview.hasOlder;
        });
      }
      try {
        const result = await api<{ messages: MessageDTO[] }>(this.messageQuery(channelId, prayerOnly, graceOnly));
        if (!this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) return;
        const page = result.messages
          .filter((message) => !inFlightMutations.removed.has(message.id))
          .map((message) => inFlightMutations.updated.get(message.id) ?? message);
        const messagesReceivedDuringLoad = this.messages.filter((message) => !messageIdsBeforeLoad.has(message.id));
        this.messages = this.dedupeMessages([...page, ...messagesReceivedDuringLoad]);
        this.prefetchedOlderMessages = [];
        this.updateMessageWindowFlagsFromRows(result.messages, "initial");
        // The window was just re-anchored; any prefetch still in flight was
        // anchored at the previous head and must not commit.
        invalidateMessageWindowKind("prefetch");
        this.prefetchingOlderMessages = false;
        this.cacheCurrentMessages();
        this.pinned = this.channels.find((ch) => ch.id === this.currentChannelId)?.pinned || null;
        if (!prayerOnly && !graceOnly) this.markChannelRead(channelId);
        void this.prefetchOlderMessages();
      } catch (error) {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) this.messageLoadError = error instanceof Error ? error.message : "消息加载失败";
        throw error;
      } finally {
        if (activeInitialLoadMutations === inFlightMutations) activeInitialLoadMutations = null;
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) {
          this.loading = false;
          this.loadingInitialMessages = false;
        }
      }
    },
    async prefetchOlderMessages() {
      if (!this.currentChannelId || !this.hasOlderMessages || this.prefetchedOlderMessages.length || this.prefetchingOlderMessages || this.loadingOlderMessages) return;
      const channelId = this.currentChannelId;
      const prayerOnly = this.prayerOnly;
      const graceOnly = this.graceOnly;
      const before = this.messages.find((message) => message.id > 0)?.id || 0;
      if (!before) return;
      const ticket = beginMessageWindowRequest("prefetch");
      this.prefetchingOlderMessages = true;
      try {
        const result = await api<{ messages: MessageDTO[] }>(this.messageQuery(channelId, prayerOnly, graceOnly, { before }));
        if (!this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) return;
        this.prefetchedOlderMessages = result.messages;
        if (result.messages.length < MESSAGE_PAGE_SIZE) this.hasOlderMessages = false;
        this.cacheCurrentMessages();
      } catch {
        // Prefetch is an optimization; visible loading will report errors.
      } finally {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) this.prefetchingOlderMessages = false;
      }
    },
    async loadOlderMessages() {
      if (!this.currentChannelId || this.loadingOlderMessages || (!this.hasOlderMessages && !this.prefetchedOlderMessages.length)) return false;
      const channelId = this.currentChannelId;
      const prayerOnly = this.prayerOnly;
      const graceOnly = this.graceOnly;
      const ticket = beginMessageWindowRequest("older");
      this.loadingOlderMessages = true;
      this.messageLoadError = "";
      try {
        const before = this.messages.find((message) => message.id > 0)?.id || 0;
        const rows = this.prefetchedOlderMessages.length
          ? this.prefetchedOlderMessages
          : before
            ? (await api<{ messages: MessageDTO[] }>(this.messageQuery(channelId, prayerOnly, graceOnly, { before }))).messages
            : [];
        if (!this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) return false;
        this.prefetchedOlderMessages = [];
        this.messages = this.dedupeMessages([...rows, ...this.messages]);
        this.updateMessageWindowFlagsFromRows(rows, "older");
        this.trimMessageWindow("older");
        // The window head moved; an in-flight prefetch anchored at the
        // previous head would interleave rows incorrectly if it committed.
        invalidateMessageWindowKind("prefetch");
        this.prefetchingOlderMessages = false;
        this.cacheCurrentMessages();
        // Re-arm the prefetch chain only after clearing the loading flag;
        // prefetchOlderMessages refuses to run while a load is in flight.
        this.loadingOlderMessages = false;
        void this.prefetchOlderMessages();
        return rows.length > 0;
      } catch (error) {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) this.messageLoadError = error instanceof Error ? error.message : "更早消息加载失败";
        return false;
      } finally {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) this.loadingOlderMessages = false;
      }
    },
    async loadNewerMessages() {
      if (!this.currentChannelId || this.loadingNewerMessages || !this.hasNewerMessages) return false;
      const channelId = this.currentChannelId;
      const prayerOnly = this.prayerOnly;
      const graceOnly = this.graceOnly;
      const ticket = beginMessageWindowRequest("newer");
      this.loadingNewerMessages = true;
      this.messageLoadError = "";
      try {
        const positiveMessages = this.messages.filter((message) => message.id > 0);
        const after = positiveMessages[positiveMessages.length - 1]?.id || 0;
        const result = after ? await api<{ messages: MessageDTO[] }>(this.messageQuery(channelId, prayerOnly, graceOnly, { after })) : { messages: [] };
        if (!this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) return false;
        this.messages = this.dedupeMessages([...this.messages, ...result.messages]);
        this.updateMessageWindowFlagsFromRows(result.messages, "newer");
        this.trimMessageWindow("newer");
        // Trimming can move the window head an in-flight prefetch anchored at.
        invalidateMessageWindowKind("prefetch");
        this.prefetchingOlderMessages = false;
        this.cacheCurrentMessages();
        return result.messages.length > 0;
      } catch (error) {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) this.messageLoadError = error instanceof Error ? error.message : "较新消息加载失败";
        return false;
      } finally {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) this.loadingNewerMessages = false;
      }
    },
    async loadMessageWindowAround(messageId: number) {
      if (!this.currentChannelId || messageId <= 0) return false;
      const channelId = this.currentChannelId;
      const prayerOnly = this.prayerOnly;
      const graceOnly = this.graceOnly;
      invalidateMessageWindowRequests();
      const ticket = beginMessageWindowRequest("initial");
      const knownIds = new Set(this.messages.map((message) => message.id));
      this.loading = true;
      this.loadingInitialMessages = true;
      this.messageLoadError = "";
      try {
        const [older, newer] = await Promise.all([
          api<{ messages: MessageDTO[] }>(this.messageQuery(channelId, prayerOnly, graceOnly, { before: messageId + 1 })),
          api<{ messages: MessageDTO[] }>(this.messageQuery(channelId, prayerOnly, graceOnly, { after: messageId }))
        ]);
        if (!this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) return false;
        if (!older.messages.some((message) => message.id === messageId)) return false;
        const receivedDuringLoad = this.messages.filter((message) => !knownIds.has(message.id));
        this.messages = this.dedupeMessages([...older.messages, ...newer.messages, ...receivedDuringLoad]);
        this.prefetchedOlderMessages = [];
        this.hasOlderMessages = older.messages.length >= MESSAGE_PAGE_SIZE;
        this.hasNewerMessages = newer.messages.length >= MESSAGE_PAGE_SIZE;
        this.oldestMessageReached = !this.hasOlderMessages;
        invalidateMessageWindowKind("prefetch");
        this.prefetchingOlderMessages = false;
        this.cacheCurrentMessages();
        if (this.hasOlderMessages) void this.prefetchOlderMessages();
        return true;
      } catch (error) {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) {
          this.messageLoadError = error instanceof Error ? error.message : "消息加载失败";
        }
        return false;
      } finally {
        if (this.isMessageWindowTicketCurrent(ticket, channelId, prayerOnly, graceOnly)) {
          this.loading = false;
          this.loadingInitialMessages = false;
        }
      }
    },
    appendLocalMessage(message: MessageDTO) {
      if (message.channelId !== this.currentChannelId || (this.prayerOnly && message.type !== "prayer") || (this.graceOnly && message.type !== "grace")) return;
      if (this.messages.some((row) => row.id === message.id)) return;
      this.messages.push(message);
      this.trimMessageWindow("newer");
      this.cacheCurrentMessages();
    },
    replaceMessage(message: MessageDTO, pendingId?: number) {
      const duplicateIndex = this.messages.findIndex((row) => row.id === message.id);
      const pendingIndex = pendingId ? this.messages.findIndex((row) => row.id === pendingId) : -1;
      if (duplicateIndex >= 0) {
        this.messages.splice(duplicateIndex, 1, message);
        if (pendingIndex >= 0 && pendingIndex !== duplicateIndex) this.messages.splice(pendingIndex, 1);
      } else if (pendingIndex >= 0) {
        this.messages.splice(pendingIndex, 1, message);
      } else {
        this.appendLocalMessage(message);
        return;
      }
      activeInitialLoadMutations?.updated.set(message.id, message);
      this.cacheCurrentMessages();
    },
    removeMessage(id: number) {
      const index = this.messages.findIndex((message) => message.id === id);
      if (index >= 0) this.messages.splice(index, 1);
      if (activeInitialLoadMutations) {
        activeInitialLoadMutations.removed.add(id);
        activeInitialLoadMutations.updated.delete(id);
      }
      this.cacheCurrentMessages();
    },
    async loadMembers(channelId?: number) {
      const targetChannelId = channelId ?? this.currentChannelId;
      if (!targetChannelId) return [];
      const accountId = this.account?.id;
      // Off-channel management still receives its own result without superseding the visible list.
      const request = targetChannelId === this.currentChannelId ? ++this.memberListRequest : null;
      const result = await api<{ members: MemberRow[] }>(`/api/channels/${targetChannelId}/members`);
      if (request === this.memberListRequest && accountId === this.account?.id && targetChannelId === this.currentChannelId) {
        this.members = result.members;
      }
      return result.members;
    },
    connectSocket() {
      if (!getToken() || this.socket?.connected) return;
      this.socket?.disconnect();
      this.connectionState = "connecting";
      const socket = markRaw(io("/", { auth: { token: getToken() }, transports: ["websocket", "polling"] }));
      let connectedOnce = false;
      this.socket = socket;
      socket.on("connect", () => {
        if (this.socket !== socket) return;
        this.connectionState = "connecting";
      });
      socket.on("session:ready", () => {
        if (this.socket !== socket || !socket.connected) return;
        const reconnecting = connectedOnce;
        connectedOnce = true;
        this.connectionState = "connected";
        void refreshThemeStyles();
        void this.loadWallpaper();
        if (this.currentChannelId) socket.emit("channel:join", { channelId: this.currentChannelId });
        if (this.account) void this.loadLikeNotifications();
        // 演示目录兜底：连接建立即拉取一次，socket 断档期间的生命周期变化由此补齐。
        void refreshSermonDirectory().catch(() => undefined);
        if (reconnecting) {
          this.unreadSeeded = false;
          void this.seedUnreadCounts();
          void this.loadStoryActivity();
          // Pinned notices and channel metadata may have changed while the
          // socket was down; reloading the list also re-derives this.pinned.
          this.startEarlyMessagePage();
          void this.loadChannels().catch(() => undefined);
        }
      });
      socket.on("connect_error", (error: Error) => {
        this.connectionState = "offline";
        if (error.message === "认证失败") void this.logout(false);
      });
      socket.on("disconnect", (reason) => {
        if (this.socket !== socket) return;
        this.connectionState = "offline";
        // 观众断线服务端即释席：本地同步释放非本人主持的入座，覆盖层随之卸载。
        releaseSermonAudienceSeat();
        if (reason !== "io server disconnect") return;
        this.socket = null;
        if (!getToken()) return;
        window.setTimeout(async () => {
          if (await this.refreshCurrentAccount()) this.connectSocket();
        }, 500);
      });
      socket.on("message:new", (message: MessageDTO) => {
        handwritingPlaybackRegistry.receive(message, this.account?.id || 0);
        this.lastIncomingMessage = message;
        this.appendLocalMessage(message);
        this.noteUnreadMessage(message);
      });
      socket.on("channel:read", (event: ChannelReadSync) => this.applyChannelRead(event));
      socket.on("message:updated", (message: MessageDTO) => {
        if (message.channelId !== this.currentChannelId || (this.prayerOnly && message.type !== "prayer") || (this.graceOnly && message.type !== "grace")) return;
        const existing = this.messages.find((row) => row.id === message.id);
        this.replaceMessage(mergeMessageUpdate(existing, message));
      });
      socket.on("message:reaction", (event: { messageId: number; channelId: number; reactions: Partial<MessageReactionsDTO> }) => {
        if (event.channelId === this.currentChannelId) this.updateMessageReactions(event.messageId, event.reactions);
      });
      socket.on("notification:read", (read: NotificationRead) => this.applyNotificationRead(read));
      socket.on("message:liked", (notification: LikeNotificationDTO) => {
        if (this.readNotificationKeys.includes(`like:${notification.id}`)) return;
        this.reactionNotificationChanges?.likes.add(notification.id);
        this.likeNotifications = [notification, ...this.likeNotifications.filter((item) => item.id !== notification.id)].slice(0, 20);
      });
      socket.on("message:favorited", (notification: FavoriteNotificationDTO) => {
        if (this.readNotificationKeys.includes(`favorite:${notification.id}`)) return;
        this.reactionNotificationChanges?.favorites.add(notification.id);
        this.favoriteNotifications = [notification, ...this.favoriteNotifications.filter((item) => item.id !== notification.id)].slice(0, 20);
      });
      socket.on("message:favorite-removed", (event: { id: number }) => {
        this.reactionNotificationChanges?.favorites.add(event.id);
        this.favoriteNotifications = this.favoriteNotifications.filter((item) => item.id !== event.id);
      });
      socket.on("story:new", () => {
        this.storyActivity = { ...this.storyActivity, hasUnreadStories: true };
      });
      socket.on("story:notification", (notification: StoryNotificationDTO) => {
        this.storyActivity = {
          ...this.storyActivity,
          notifications: [notification, ...this.storyActivity.notifications.filter((item) => item.id !== notification.id)].slice(0, 20)
        };
      });
      socket.on("message:typing", (event: { channelId: number; actor: { id: number; displayName: string }; state: "start" | "stop" }) => {
        if (event.channelId !== this.currentChannelId || event.actor.id === this.account?.actorId) return;
        const key = String(event.actor.id);
        if (this.typing[key]?.timer) window.clearTimeout(this.typing[key].timer);
        if (event.state === "stop") {
          delete this.typing[key];
          return;
        }
        const timer = window.setTimeout(() => delete this.typing[key], 12000);
        this.typing[key] = { displayName: event.actor.displayName, timer };
      });
      socket.on("presence:updated", (users) => (this.online = users));
      // 讲道经文：state 只推房间内成员，applySermonState 按本人主持的/入座的演示定向应用。
      setSermonOwnAccountId(this.account?.id ?? null);
      socket.on("sermon:state", (state: SermonStateDTO) => applySermonState(state));
      socket.on("sermon:request:decided", (event: { messageId: number; approve: boolean; until: string | null }) => applySermonRequestDecision(event));
      socket.on("sermon:directory", (list: Parameters<typeof applySermonDirectory>[0]) => applySermonDirectory(list));
      socket.on("sermon:preview", (event: SermonPresentationPreviewEvent) => applySermonPreview(event));
      socket.on("sermon:invited", (event: SermonInvitedEvent) => applySermonInvited(event));
      socket.on("sermon:removed", (event: SermonRemovedEvent) => applySermonRemoved(event));
      socket.on("sermon:ended", (event: SermonEndedEvent) => applySermonEnded(event));
      socket.on("pinned:updated", (event: { channelId: number; pinned: PinnedDTO | null }) => {
        const ch = this.channels.find((c) => c.id === event.channelId);
        const previous = event.channelId === this.currentChannelId ? this.pinned : ch?.pinned;
        const pinned = event.pinned && previous?.id === event.pinned.id && previous.version === event.pinned.version
          ? { ...event.pinned, dismissed: previous.dismissed }
          : event.pinned;
        if (ch) ch.pinned = pinned;
        if (event.channelId === this.currentChannelId) this.pinned = pinned;
      });
      socket.on("voice:listened", (event: { messageId: number }) => {
        const message = this.messages.find((m) => m.id === event.messageId);
        if (message) message.voiceListened = true;
        if (this.pinned?.message?.id === event.messageId) this.pinned.message.voiceListened = true;
      });
      socket.on("messages:refresh", (event: { channelId: number }) => {
        if (event.channelId === this.currentChannelId) this.loadMessages();
      });
      socket.on("channel:updated", (event?: { action?: string; channel?: ChannelDTO; channelId?: number }) => {
        const incoming = event?.channel;
        const existing = incoming ? this.channels.find((ch) => ch.id === incoming.id) : null;
        if (incoming && existing) {
          mergeChannelUpdate(existing, incoming);
          return;
        }
        if (incoming && event?.action === "reception-created") {
          this.channels.push(incoming);
          return;
        }
        // New channels, deletions, and payload-less events still reload.
        void this.loadChannels();
      });
      socket.on("account:updated", (account: AccountDTO) => {
        if (account.id === this.account?.id) this.account = account;
      });
      socket.on("reception:closed", () => {
        if (!this.account?.isGuest) {
          void this.loadChannels();
          return;
        }
        window.dispatchEvent(new Event("reception-closed"));
        void this.logout(false);
      });
      socket.on("wallpaper:updated", () => { void this.loadWallpaper(); });
      socket.on(THEME_STYLES_EVENT, () => { void refreshThemeStyles(); });
      socket.on("appearance:updated", (appearance: AppearanceDTO) => { this.appearance = appearance; void syncHandwritingFont(appearance.readingFont); void this.loadWallpaper(); });
    }
  }
});
