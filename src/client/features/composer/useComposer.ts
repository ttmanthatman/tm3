import { bookNarrationLabel, type BookNarration, type BookNarrationEntry } from "@shared/bookNarration";
import { computed, nextTick, ref, watch, type Ref } from "vue";
import {
  ArrowDown,
  CloudRain,
  Droplet,
  FileText,
  Headphones,
  HeartHandshake,
  Mic,
  Plane,
  Sparkles,
  Vibrate,
  WandSparkles
} from "lucide-vue-next";
import type { MessageDTO, MessageEffect, MessageEffectPayload, MusicTrackDTO } from "@shared/types";
import { loadUnconfirmedSends, saveUnconfirmedSends, type UnconfirmedSend } from "./unconfirmedSends.js";
import {
  composerDraftAfterSend,
  isComposerSendKey,
  isTouchDevice,
  type MessageSendResult
} from "../../messageSending";
import { useChatStore } from "../../store";
import { buildListenDraft, isListenDraft, LISTEN_COMMAND } from "../listen/listenComposer";
import { listenPlaylistContent } from "@shared/listenPlaylist";
import { BIBLE_STUDY_ASSISTANT, bibleStudyMention, isBibleStudyRoom } from "@shared/bibleStudy";

type IconComponent = typeof Sparkles;
const effectCommands: Array<{ command: string; effect: MessageEffect; label: string; hint: string; icon: IconComponent }> = [
  { command: "/闪动", effect: "flash", label: "闪动", hint: "气泡持续换色", icon: Sparkles },
  { command: "/流光", effect: "shine", label: "流光", hint: "文字金属反光", icon: WandSparkles },
  { command: "/震动", effect: "shake", label: "震动", hint: "气泡持续颤抖", icon: Vibrate },
  { command: "/飞机", effect: "fly", label: "飞机", hint: "文字横向循环飞行", icon: Plane },
  { command: "/水滴", effect: "drip", label: "水滴", hint: "液滴下落并撞出水花", icon: Droplet },
  { command: "/下雨", effect: "rain", label: "下雨", hint: "聊天室下 15 秒大雨", icon: CloudRain },
  { command: "/哎呀", effect: "oops", label: "哎呀", hint: "点一下，文字会随机掉下来", icon: ArrowDown }
];
const prayerCommand = { command: "/代祷", label: "代祷", hint: "生成频道代祷卡片", icon: HeartHandshake };
const graceCommand = { command: "/恩典", label: "恩典", hint: "发送频道恩典卡片", icon: Sparkles };
const sermonRequestCommand = { command: "/申请演讲", label: "申请演讲", hint: "生成讲道权限申请卡", icon: Mic };
const markdownCommand = { command: "/Markdown", label: "Markdown", hint: "本条消息按 Markdown 渲染", icon: FileText };
export type SlashCommandSuggestion =
  | { kind: "prayer"; command: string; label: string; hint: string; icon: IconComponent }
  | { kind: "grace"; command: string; label: string; hint: string; icon: IconComponent }
  | { kind: "sermonRequest"; command: string; label: string; hint: string; icon: IconComponent }
  | { kind: "listen"; command: string; label: string; hint: string; icon: IconComponent }
  | { kind: "format"; command: string; label: string; hint: string; icon: IconComponent }
  | ({ kind: "effect" } & (typeof effectCommands)[number]);

export type ComposerParseResult = { content: string; effect?: MessageEffect; type?: "text" | "prayer" | "grace" | "sermon_request" | "listen"; contentFormat?: "markdown" };
export type ComposerAudioMention = MusicTrackDTO | BookNarration;
export type ComposerMentionToken = { start: number; end: number; query: string };

export function messageEffect(message: MessageDTO): MessageEffect | null {
  const payload = message.payload as MessageEffectPayload | undefined;
  const effect = payload?.effect;
  return effect && effectCommands.some((item) => item.effect === effect) ? effect : null;
}

interface UseComposerOptions {
  input: Ref<string>;
  composerFocused: Ref<boolean>;
  selectedMusicMention: Ref<ComposerAudioMention | null>;
  /** 「/听」草稿里按选择顺序累积的歌曲；发送时按正文中 `@@歌名` 的位置重排 */
  listenMusicMentions: Ref<MusicTrackDTO[]>;
  composerCaret: Ref<number>;
  composerSuggestionIndex: Ref<number>;
  composerSuggestionSuppressed: Ref<boolean>;
  replyTo: Ref<MessageDTO | null>;
  musicMentionToken: Ref<ComposerMentionToken | null>;
  composerInput: Ref<HTMLTextAreaElement | null>;
  composerPanel: Ref<"voice" | "more" | null>;
  messageSendPending: Ref<boolean>;
  messageSendStatus: Ref<string>;
  clearMessageSendStatus: () => void;
  sendMessage: (payload: unknown) => Promise<MessageSendResult>;
  openEnteredChannel: (channelId: number) => Promise<void>;
  openGraceComposer: (prefill: string) => void;
  prayerComposerPhoto: Ref<File | null>;
  uploadPrayerImage: (file: File, channelId: number) => Promise<number>;
  clearPrayerComposerPhoto: () => void;
  isRecording: Ref<boolean>;
  recordingBusy?: Ref<boolean>;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  audioFile: Ref<File | null>;
  sortedMusicTracks: () => MusicTrackDTO[];
  bookNarrations?: () => BookNarrationEntry[];
  chooseActiveSuggestion: () => void;
}

export function useComposer(options: UseComposerOptions) {
  // Production chunks can form a cycle through listenComposer and the store.
  // Read its command after module initialization, when the composer is created.
  const listenCommand = { command: LISTEN_COMMAND, label: "一起听", hint: "写经文、@@ 选歌，按顺序组成播放清单", icon: Headphones };
  const store = useChatStore();
  const bibleStudyRoom = computed(() => isBibleStudyRoom(store.currentChannel?.directKey));
  const unconfirmedSends = ref<UnconfirmedSend[]>([]);
  const visibleUnconfirmedSends = computed(() => unconfirmedSends.value.filter((row) => row.channelId === store.currentChannelId));

  function persistUnconfirmed() {
    if (store.account?.id) saveUnconfirmedSends(store.account.id, unconfirmedSends.value);
  }

  function confirmUnconfirmed(clientRequestId: string, clearDraft = false) {
    const row = unconfirmedSends.value.find((item) => item.clientRequestId === clientRequestId);
    if (!row) return;
    unconfirmedSends.value = unconfirmedSends.value.filter((item) => item.clientRequestId !== clientRequestId);
    persistUnconfirmed();
    if (clearDraft && input.value === row.draft && store.currentChannelId === row.channelId) {
      input.value = "";
      selectedMusicMention.value = null;
      listenMusicMentions.value = [];
      replyTo.value = null;
      if (row.payload.type === "prayer") options.clearPrayerComposerPhoto();
    }
  }

  watch(() => store.account?.id, (accountId, previousId) => {
    if (previousId && previousId !== accountId) saveUnconfirmedSends(previousId, []);
    unconfirmedSends.value = accountId ? loadUnconfirmedSends(accountId) : [];
  }, { immediate: true, flush: "sync" });

  watch(() => store.lastIncomingMessage, (message) => {
    if (message?.clientRequestId && message.sender.id === store.account?.actorId) confirmUnconfirmed(message.clientRequestId, true);
  });

  async function checkUnconfirmedStatus() {
    const socket = store.socket;
    if (!socket?.connected) return;
    for (const row of [...unconfirmedSends.value]) {
      const response = await new Promise<{ state?: string }>((resolve) => {
        socket.timeout(10_000).emit("message:status", { clientRequestId: row.clientRequestId }, (error: Error | null, result?: { state?: string }) => {
          resolve(error ? {} : result || {});
        });
      });
      if (response.state === "sent") confirmUnconfirmed(row.clientRequestId, true);
    }
  }

  watch(
    () => [store.connectionState, store.account?.id] as const,
    ([state, accountId]) => {
      if (state === "connected" && accountId) void checkUnconfirmedStatus();
    },
    { immediate: true }
  );

  async function retryUnconfirmed(row: UnconfirmedSend) {
    if (!store.account?.id || options.messageSendPending.value) return;
    const result = await options.sendMessage(row.payload);
    if (result.ok) {
      confirmUnconfirmed(row.clientRequestId, true);
      await openEnteredChannel(result.enteredChannelId, row.channelId);
    } else if (result.code === "not_sent" || result.code === "conflict") {
      unconfirmedSends.value = unconfirmedSends.value.filter((item) => item.clientRequestId !== row.clientRequestId);
      persistUnconfirmed();
    }
  }
  async function openEnteredChannel(channelId: number | undefined, fromChannelId: number) {
    if (!channelId || store.currentChannelId !== fromChannelId) return;
    try {
      await store.loadChannels();
      if (store.currentChannelId === fromChannelId) await options.openEnteredChannel(channelId);
    } catch (error) {
      options.messageSendStatus.value = error instanceof Error ? error.message : "问答式查经打开失败";
    }
  }

  const input = options.input;
  const composerFocused = options.composerFocused;
  const selectedMusicMention = options.selectedMusicMention;
  const listenMusicMentions = options.listenMusicMentions;
  const composerCaret = options.composerCaret;
  const composerSuggestionIndex = options.composerSuggestionIndex;
  const composerSuggestionSuppressed = options.composerSuggestionSuppressed;
  const replyTo = options.replyTo;
  const musicMentionToken = options.musicMentionToken;
  let lastTypingEmitAt = 0;

  function consumeLeadingCommand(value: string, command: string) {
    if (value === command) return "";
    if (value.startsWith(`${command} `) || value.startsWith(`${command}\n`)) return value.slice(command.length).trim();
    return null;
  }

  function parseComposerText(value: string): ComposerParseResult {
    let content = value.trim();
    let effect: MessageEffect | undefined;
    let type: ComposerParseResult["type"];
    let contentFormat: "markdown" | undefined;
    let consumed = true;

    while (consumed) {
      consumed = false;
      const markdownContent = consumeLeadingCommand(content, markdownCommand.command);
      if (markdownContent !== null) {
        contentFormat = "markdown";
        content = markdownContent;
        consumed = true;
        continue;
      }
      const prayerContent = consumeLeadingCommand(content, prayerCommand.command);
      if (prayerContent !== null) {
        type = "prayer";
        content = prayerContent;
        consumed = true;
        continue;
      }
      const graceContent = consumeLeadingCommand(content, graceCommand.command);
      if (graceContent !== null) {
        type = "grace";
        content = graceContent;
        consumed = true;
        continue;
      }
      const sermonRequestContent = consumeLeadingCommand(content, sermonRequestCommand.command);
      if (sermonRequestContent !== null) {
        type = "sermon_request";
        content = sermonRequestContent;
        consumed = true;
        continue;
      }
      const listenContent = consumeLeadingCommand(content, listenCommand.command);
      if (listenContent !== null) {
        type = "listen";
        content = listenContent;
        consumed = true;
        continue;
      }
      for (const command of effectCommands) {
        const effectContent = consumeLeadingCommand(content, command.command);
        if (effectContent === null) continue;
        effect = command.effect;
        if (!type) type = "text";
        content = effectContent;
        consumed = true;
        break;
      }
    }

    return { content, effect, type, contentFormat };
  }

  function mentionTokenAtCursor(value: string, caret: number) {
    const beforeCursor = value.slice(0, caret);
    const match = beforeCursor.match(/(^|[\s，。！？、,.!?:;；：])@([^\s@，。！？、,.!?:;；：]*)$/);
    if (!match) return null;
    return {
      start: beforeCursor.length - match[2].length - 1,
      end: caret,
      query: match[2]
    };
  }

  function slashCommandTokenAtCursor(value: string, caret: number) {
    const beforeCursor = value.slice(0, caret);
    const firstLine = beforeCursor.split(/\r?\n/, 1)[0] || "";
    if (firstLine === "/" || /^\/[^\s/]*$/.test(firstLine)) {
      return { kind: "root" as const, start: 0, end: caret, query: firstLine };
    }
    const prayerEffectMatch = beforeCursor.match(/^\/代祷\s+(\/[^\s/]*)$/);
    if (prayerEffectMatch) {
      return {
        kind: "prayer-effect" as const,
        start: beforeCursor.length - prayerEffectMatch[1].length,
        end: caret,
        query: prayerEffectMatch[1]
      };
    }
    return null;
  }

  const slashCommandToken = computed(() => slashCommandTokenAtCursor(input.value, composerCaret.value));
  const matchingSlashCommands = computed<SlashCommandSuggestion[]>(() => {
    if (bibleStudyRoom.value) return [];
    const token = slashCommandToken.value;
    if (!token) return [];
    if (token.kind === "prayer-effect") {
      return [
        { ...markdownCommand, kind: "format" as const },
        ...effectCommands.map((item) => ({ ...item, kind: "effect" as const }))
      ].filter((item) => item.command.toLowerCase().startsWith(token.query.toLowerCase()));
    }
    return [
      { ...markdownCommand, kind: "format" as const },
      { ...prayerCommand, kind: "prayer" as const },
      { ...graceCommand, kind: "grace" as const },
      { ...sermonRequestCommand, kind: "sermonRequest" as const },
      { ...listenCommand, kind: "listen" as const },
      ...effectCommands.map((item) => ({ ...item, kind: "effect" as const }))
    ].filter((item) => item.command.toLowerCase().startsWith(token.query.toLowerCase()));
  });
  const mentionToken = computed(() => mentionTokenAtCursor(input.value, composerCaret.value));
  const matchingMentionMembers = computed(() => {
    const token = mentionToken.value;
    if (!token || bibleStudyRoom.value) return [];
    const query = token.query.trim().toLowerCase();
    const assistant = { ...BIBLE_STUDY_ASSISTANT, id: -1, kind: "virtual" as const };
    return [assistant, ...store.members].filter((member) => {
      if (!member.displayName.trim()) return false;
      if (!query) return true;
      return member.displayName.toLowerCase().includes(query) || (member.username || "").toLowerCase().includes(query);
    });
  });
  const matchingMusicMentionTracks = computed(() => {
    const token = musicMentionToken.value;
    if (!token || bibleStudyRoom.value) return [];
    const query = token.query.trim().toLowerCase();
    const tracks = options.sortedMusicTracks().filter(track =>
      !query || track.title.toLowerCase().includes(query) || track.fileName.toLowerCase().includes(query));
    if (isListenDraft(input.value)) return tracks;
    const narrations = (options.bookNarrations?.() ?? []).filter(book =>
      book.isPublished && (!query || `${book.title} 图书解说 ${book.author}`.toLowerCase().includes(query)));
    return [...narrations, ...tracks];
  });
  const activeComposerSuggestionKind = computed<"music" | "mention" | "effect" | null>(() => {
    if (matchingMusicMentionTracks.value.length > 0) return "music";
    if (matchingMentionMembers.value.length > 0) return "mention";
    if (matchingSlashCommands.value.length > 0) return "effect";
    return null;
  });
  const composerSuggestionCount = computed(() =>
    activeComposerSuggestionKind.value === "music"
      ? matchingMusicMentionTracks.value.length
      : activeComposerSuggestionKind.value === "mention"
        ? matchingMentionMembers.value.length
        : matchingSlashCommands.value.length
  );
  const showComposerSuggestionMenu = computed(() => !composerSuggestionSuppressed.value && !!activeComposerSuggestionKind.value && composerSuggestionCount.value > 0);
  watch(composerSuggestionCount, (count) => {
    if (composerSuggestionIndex.value >= count) composerSuggestionIndex.value = 0;
  });
  const canSendText = computed(() => {
    if (bibleStudyRoom.value) return !!input.value.trim();
    return !!selectedMusicMention.value || !!parseComposerText(input.value).content;
  });
  const socketReadyToSend = computed(() => store.connectionState === "connected" && store.socket?.connected === true);
  const composerSendStatus = computed(() => {
    if (options.messageSendPending.value) return "正在发送…";
    if (canSendText.value && !socketReadyToSend.value) {
      return store.connectionState === "connecting" ? "正在连接……" : "连接恢复后再发送";
    }
    return options.messageSendStatus.value;
  });
  const composerSendState = computed(() => {
    if (options.messageSendPending.value) return "pending";
    if (canSendText.value && !socketReadyToSend.value) return "retry";
    return options.messageSendStatus.value ? "failed" : undefined;
  });
  watch(
    () => store.connectionState,
    (state) => {
      if (state === "connected" && options.messageSendStatus.value === "连接恢复后再发送") options.clearMessageSendStatus();
    }
  );

  function syncComposerCaret() {
    const el = options.composerInput.value;
    composerCaret.value = el?.selectionStart ?? input.value.length;
  }

  function chooseSlashCommand(item: SlashCommandSuggestion) {
    const token = slashCommandToken.value;
    const command = item.command;
    const start = token?.start ?? 0;
    const end = token?.end ?? input.value.length;
    input.value = `${input.value.slice(0, start)}${command} ${input.value.slice(end)}`;
    options.composerPanel.value = null;
    composerSuggestionSuppressed.value = true;
    nextTick(() => {
      options.composerInput.value?.focus();
      const cursor = start + command.length + 1;
      options.composerInput.value?.setSelectionRange(cursor, cursor);
      syncComposerCaret();
    });
  }

  function startPrayerComposer() {
    input.value = "/代祷 ";
    options.composerPanel.value = null;
    nextTick(() => {
      options.composerInput.value?.focus();
      options.composerInput.value?.setSelectionRange(input.value.length, input.value.length);
      syncComposerCaret();
    });
  }

  function chooseMentionSuggestion(member: { displayName: string }) {
    const token = mentionToken.value;
    const mention = `@${member.displayName} `;
    const start = token?.start ?? input.value.length;
    const end = token?.end ?? input.value.length;
    input.value = `${input.value.slice(0, start)}${mention}${input.value.slice(end)}`;
    options.composerPanel.value = null;
    composerSuggestionSuppressed.value = true;
    nextTick(() => {
      options.composerInput.value?.focus();
      const cursor = start + mention.length;
      options.composerInput.value?.setSelectionRange(cursor, cursor);
      syncComposerCaret();
    });
  }

  function removeMusicMention() {
    const marker = selectedMusicMention.value ? `@@${selectedMusicMention.value.title}` : "";
    if (marker) input.value = input.value.replace(marker, "").replace(/[ \t]{2,}/g, " ").trim();
    selectedMusicMention.value = null;
    nextTick(() => options.composerInput.value?.focus());
  }

  /** 草稿是否处于「/听」模式：此时 @@ 可以反复选歌，歌曲累积在 listenMusicMentions */
  const listenComposerActive = computed(() => isListenDraft(input.value));

  function removeListenMention(index: number) {
    const track = listenMusicMentions.value[index];
    if (!track) return;
    const marker = `@@${track.title}`;
    const at = input.value.indexOf(marker);
    if (at >= 0) input.value = `${input.value.slice(0, at)}${input.value.slice(at + marker.length)}`.replace(/[ \t]{2,}/g, " ");
    listenMusicMentions.value = listenMusicMentions.value.filter((_, position) => position !== index);
    nextTick(() => options.composerInput.value?.focus());
  }

  async function sendText() {
    if (options.messageSendPending.value) return;
    const retry = unconfirmedSends.value.find((item) => item.channelId === store.currentChannelId && item.draft === input.value);
    if (retry) return retryUnconfirmed(retry);
    const studyText = bibleStudyRoom.value || bibleStudyMention(input.value.trim()) !== null;
    const parsed = studyText ? { content: input.value.trim(), type: "text" as const } : parseComposerText(input.value);
    const musicMention = studyText ? null : selectedMusicMention.value;
    // /恩典 不发文本消息：打开恩典记录弹窗，输入内容预填进弹窗。
    if (!studyText && (parsed.type === "grace" || store.graceOnly) && !musicMention) {
      input.value = "";
      composerSuggestionSuppressed.value = true;
      options.openGraceComposer(parsed.content);
      return;
    }
    // /听：正文里的经文引用与 @@歌曲 按出现顺序组成播放清单，作为 text 消息的 listen_playlist payload 发出，
    // 引用解析与歌曲校验在服务端完成；正文摘要先用草稿文字，服务端会按解析结果重写。
    const listenDraft = parsed.type === "listen" ? buildListenDraft(parsed.content, listenMusicMentions.value) : null;
    if (listenDraft && !listenDraft.items.length) {
      options.messageSendStatus.value = "请写一处经文，或用 @@ 选一首歌";
      return;
    }
    const narration = musicMention && "bookId" in musicMention ? musicMention : null;
    const narrationComment = narration ? parsed.content.replace(`@@${narration.title}`, "").trim() : "";
    const normalizedContent = narration ? bookNarrationLabel(narration) : listenDraft
      ? listenPlaylistContent(listenDraft.preview, listenDraft.note)
      : parsed.content || (musicMention ? `提及歌曲：${musicMention.title}` : "");
    if (!normalizedContent || !store.currentChannelId) return;
    // Parsing slash commands trims text. Preserve a typed final space on the
    // wire so the server can derive the assistant opt-out from the raw input.
    const content = normalizedContent + (/[ \u00a0]$/.test(input.value) ? " " : "");
    const originalInput = input.value;
    const originalMusicMention = musicMention;
    const originalListenMentions = listenMusicMentions.value;
    const originalReply = replyTo.value;
    const messageType = listenDraft || musicMention || parsed.type === "listen" ? "text" : parsed.type || (store.prayerOnly ? "prayer" : "text");
    let prayerImageMessageId: number | null = null;
    if (messageType === "prayer" && options.prayerComposerPhoto.value) {
      try {
        prayerImageMessageId = await options.uploadPrayerImage(options.prayerComposerPhoto.value, store.currentChannelId);
      } catch (error) {
        alert(error instanceof Error ? error.message : "照片上传失败");
        return;
      }
    }
    const messagePayload = narration
      ? { kind: "book_narration", bookId: narration.bookId, ...(narrationComment ? { comment: narrationComment } : {}) }
      : listenDraft
      ? { kind: "listen_playlist", items: listenDraft.items, ...(listenDraft.note ? { note: listenDraft.note } : {}) }
      : {
          ...(messageType === "prayer" ? { kind: "prayer", status: "active" } : {}),
          ...(messageType === "sermon_request" ? { note: content } : {}),
          ...(parsed.effect ? { effect: parsed.effect } : {}),
          ...(parsed.contentFormat ? { contentFormat: parsed.contentFormat } : {}),
          ...(musicMention && "id" in musicMention ? { musicTrackId: musicMention.id } : {}),
          ...(prayerImageMessageId ? { imageMessageId: prayerImageMessageId } : {})
        };
    const payload = {
      channelId: store.currentChannelId,
      content,
      type: messageType,
      payload: Object.keys(messagePayload).length ? messagePayload : undefined,
      replyToId: originalReply?.id || null,
      clientRequestId: crypto.randomUUID()
    };
    const unconfirmed = { clientRequestId: payload.clientRequestId, channelId: payload.channelId, draft: originalInput, payload };
    unconfirmedSends.value = [...unconfirmedSends.value, unconfirmed];
    persistUnconfirmed();
    const result = await options.sendMessage(payload);
    if (result.ok) confirmUnconfirmed(payload.clientRequestId);
    else if (result.reason === "disconnected" || result.reason === "busy" || result.code === "not_sent" || result.code === "conflict") {
      unconfirmedSends.value = unconfirmedSends.value.filter((item) => item.clientRequestId !== payload.clientRequestId);
      persistUnconfirmed();
    }
    const submittedComposerIsCurrent =
      input.value === originalInput &&
      (studyText || selectedMusicMention.value === originalMusicMention) &&
      listenMusicMentions.value === originalListenMentions &&
      replyTo.value === originalReply;
    if (submittedComposerIsCurrent) {
      input.value = composerDraftAfterSend(result, originalInput, input.value);
      if (result.ok) {
        selectedMusicMention.value = null;
        listenMusicMentions.value = [];
        replyTo.value = null;
        if (prayerImageMessageId) options.clearPrayerComposerPhoto();
      }
    }
    if (result.ok) await openEnteredChannel(result.enteredChannelId, payload.channelId);
  }

  function toggleMorePanel() {
    if (options.isRecording.value) return;
    options.composerPanel.value = options.composerPanel.value === "more" ? null : "more";
  }

  async function toggleVoicePanel() {
    if (options.recordingBusy?.value) return;
    if (options.isRecording.value) {
      options.stopRecording();
      return;
    }
    if (options.composerPanel.value !== "voice") {
      options.composerPanel.value = "voice";
      if (!options.audioFile.value) await options.startRecording();
      return;
    }
    if (!options.audioFile.value) options.composerPanel.value = null;
  }

  function onInput() {
    syncComposerCaret();
    composerSuggestionIndex.value = 0;
    composerSuggestionSuppressed.value = false;
    if (!store.currentChannelId) return;
    // Throttle typing signals to one per window; the server also debounces.
    const now = Date.now();
    if (now - lastTypingEmitAt < 3000) return;
    lastTypingEmitAt = now;
    store.socket?.emit("message:typing", { channelId: store.currentChannelId, state: "start" });
  }

  function onKeydown(event: KeyboardEvent) {
    if (showComposerSuggestionMenu.value) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const count = composerSuggestionCount.value;
        composerSuggestionIndex.value = count ? (composerSuggestionIndex.value + direction + count) % count : 0;
        return;
      }
      if ((event.key === "Enter" && !event.shiftKey && !event.isComposing) || event.key === "Tab") {
        event.preventDefault();
        options.chooseActiveSuggestion();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        composerSuggestionSuppressed.value = true;
        return;
      }
    }
    if (isComposerSendKey(event) && !isTouchDevice()) {
      event.preventDefault();
      void sendText();
    }
  }

  function pickReply(message: MessageDTO) {
    replyTo.value = message;
  }

  return {
    unconfirmedSends: visibleUnconfirmedSends,
    retryUnconfirmed,
    slashCommandToken,
    matchingSlashCommands,
    mentionToken,
    matchingMentionMembers,
    matchingMusicMentionTracks,
    activeComposerSuggestionKind,
    composerSuggestionCount,
    showComposerSuggestionMenu,
    canSendText,
    socketReadyToSend,
    composerSendStatus,
    composerSendState,
    parseComposerText,
    syncComposerCaret,
    chooseSlashCommand,
    startPrayerComposer,
    chooseMentionSuggestion,
    removeMusicMention,
    listenComposerActive,
    removeListenMention,
    sendText,
    toggleMorePanel,
    toggleVoicePanel,
    onInput,
    onKeydown,
    pickReply,
    messageEffect
  };
}
