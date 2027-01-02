<script setup lang="ts">
import { vBackdropClick } from "./ui/backdropClick";
// 图书室：书架 + EPUB 阅读器。
// 懒加载编排：本组件由 App.vue defineAsyncComponent 分包，进入聊天室不下载；
// 打开书架只加载书单；打开图书时并行准备 EPUB 视图与内容。
// 点按即可流式阅读；长按菜单分别提供离线缓存和 EPUB 文件下载。
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { Settings, ArrowLeft, Headphones, Heart, ListTree, LoaderCircle, Maximize2, MessagesSquare, Minimize2, Minus, Plus, NotebookPen, Send, X } from "lucide-vue-next";
import { FootnoteHandler } from "foliate-js/footnotes.js";
import type { BibleLookupDTO, BookDTO, BookReaderPresenceDTO } from "@shared/types";
import { api, getToken } from "../api";
import { bookClickAction, downloadBook, isBookDownloaded, removeBookDownload, type BookDownloadState } from "../books/cache";
import {
  bookTapAction,
  bookFootnoteTargetId,
  buildBookCSS,
  bookCoverUrl,
  bookFileUrl,
  createEpubBook,
  createStreamingLoader,
  ContinuousBookReader,
  DEFAULT_READER_STYLE,
  globalFraction,
  isBookTouchDrag,
  nudgeFromSectionBoundaries,
  paginatedBookFraction,
  preloadAdjacentSections,
  readerLayoutMetrics,
  readerStyleFromStored,
  READER_THEMES,
  resolveBookLink,
  sectionFractions,
  type ContinuousReaderLocation,
  type EpubBook,
  type FoliateView,
  type ReaderStyle
} from "../books/reader";

import { commentaryFraction } from "../features/books/commentary";
import { attachBookScriptureLinks, bookScriptureMatches } from "../features/books/bookScriptureLinks";
import { applyBookTypography } from "../features/books/bookTypography";
import { clearBookNeighborPreloads } from "../features/books/bookAdjacentPreload";
import { createBookReaderLocations } from "../features/books/bookReaderLocations";
import { bookTextModel } from "../features/books/bookTextModel";
import { useBookPanelGeometry } from "../features/books/useBookPanelGeometry";
import { paginatedSpan, useBookActivity } from "../features/books/useBookActivity";
import { useBookProgress } from "../features/books/useBookProgress";
import { useBookShelfSort } from "../features/books/useBookShelfSort";
import { useBookFileDownload } from "../features/books/useBookFileDownload";
import BookAudiobookControls from "../features/books/BookAudiobookControls.vue";
import { useAudiobook } from "../features/books/useAudiobook";
import { useShelfAudiobookSynthesis } from "../features/books/useShelfAudiobookSynthesis";
import BookReadingActions from "../features/books/BookReadingActions.vue";
import type { BookNarration, BookNarrationEntry } from "@shared/bookNarration";
import BookNarrationManager from "../features/books/BookNarrationManager.vue";
import BookShelfItem from "../features/books/BookShelfItem.vue";
import BookReaderPresence from "../features/books/BookReaderPresence.vue";
import { useBookSelection } from "../features/books/useBookSelection";
import BookActivityPanel from "../features/books/BookActivityPanel.vue";
import BookNoteSplit from "../features/books/BookNoteSplit.vue";
import { useBookNoteHighlights } from "../features/books/useBookNoteHighlights";
import { useBookQuoteNavigation } from "../features/books/useBookQuoteNavigation";
import { useChatStore } from "../store";
import type { BookLocation, BookReadingContext } from "../features/books/bookReading";

const props = defineProps<{ initialLocation?: BookLocation | null; activeChannelId?: number | null; readers?: BookReaderPresenceDTO[]; split: boolean; splitAvailable: boolean; active: boolean; scriptureSplit: boolean; narrations: Map<number, BookNarrationEntry>; narrationError: string }>();
const fullscreenLabel = computed(() => props.split ? "图书室全屏" : "缩小图书室，恢复分屏");
const actions = ref<InstanceType<typeof BookReadingActions> | null>(null);
const invitation = ref<BookLocation | null>(props.initialLocation ?? null);
const invitationNotice = ref("");
const store = useChatStore();
const preciseProgress = useBookProgress(() => store.account?.id);
const syncState = preciseProgress.state;
const dismissedSyncConflict = ref<string | null>(null);
const syncConflictKey = computed(() => `${activeBook.value?.id}:${syncState.value.remote?.revision}`);
const syncConflictVisible = computed(() => syncState.value.status === "conflict" && dismissedSyncConflict.value !== syncConflictKey.value);
const noteSplit = ref<InstanceType<typeof BookNoteSplit> | null>(null);
const noteSplitOpen = ref(false);
const canSplitNotes = computed(() => !!store.account && !store.account.isGuest);
const noteWidth = ref(34);
const noteSplitStyle = computed(() => noteSplitOpen.value && canSplitNotes.value
  ? { "--note-width": `max(min(155px, 44%), ${noteWidth.value}%)` } : {});
const bottomBarElement = ref<HTMLElement | null>(null);
async function toggleNoteSplit() {
  if (noteSplit.value?.pending && !await noteSplit.value.finish()) return;
  noteSplitOpen.value = !noteSplitOpen.value;
}
const noteHighlights = useBookNoteHighlights({
  publication: () => locations.publication(),
  sectionHref: index => locations.sectionHref(index),
  cfiRange: (cfi, doc) => locations.cfiRange(cfi, doc),
  bookId: () => activeBook.value?.id,
  accountId: () => store.account?.isGuest ? undefined : store.account?.id,
  sectionFractions: () => epubBook ? sectionFractions(epubBook.sections) : [0, 1],
  chapter: (index) => tocSectionLabels.get(index) ?? "",
  openNote: (note) => noteSplit.value ? noteSplit.value.focus(note.id) : actions.value?.openNote(note)
});
const noteHighlightsError = noteHighlights.error;
const locations = createBookReaderLocations(() => epubBook, () => activeBook.value?.id);
const quoteNavigation = useBookQuoteNavigation({
  publication: locations.publication,
  sectionHref: locations.sectionHref,
  sectionIndex: locations.sectionIndex,
  cfiRange: locations.cfiRange,
  sectionFractions: () => epubBook ? sectionFractions(epubBook.sections) : [0, 1],
  navigateFraction: async (fraction) => {
    if (continuousReader) await continuousReader.goToFraction(fraction);
    else await view?.goToFraction(fraction);
  },
  navigateRange: async (doc, index, range, topInset) => {
    if (continuousReader) continuousReader.goToRange(doc, range, topInset);
    else await view?.renderer.goTo?.({ index, anchor: () => range });
  }
});
const navigationStatus = quoteNavigation.status;
const navigationNotice = computed(() => quoteNavigation.error.value || ({ exact: "", recovered: "已根据原文恢复位置", approximate: "", ambiguous: "原文有多处匹配，无法确认位置", "revision-mismatch": "图书或文字版本不一致，未应用原位置", "not-found": "未找到可显示的原文，当前为近似阅读位置" })[navigationStatus.value ?? "exact"]);
function currentContext(book = activeBook.value, fraction = sliderValue.value): BookReadingContext | null {
  return book ? { bookId: book.id, title: book.title, chapter: chapterLabel.value.slice(0, 300), fraction, quote: "" } : null;
}
function currentReadingLocation(): BookLocation | undefined {
  if (quoteNavigation.currentLocation.value?.bookId === activeBook.value?.id) return quoteNavigation.currentLocation.value ?? undefined;
  const context = currentContext();
  if (!context) return;
  const anchor = continuousReader?.captureAnchor();
  const doc = anchor?.doc ?? view?.renderer.getContents()[0]?.doc;
  const range = anchor ? bookTextModel(anchor.doc).range(anchor.start, anchor.end) : view?.lastLocation?.range;
  const locator = doc && range ? locations.capture(doc, range, context.fraction) : null;
  return { ...context, ...(locator ? { locator } : {}) };
}
const { selection, bind: bindSelection, clear: clearSelection, unbind: unbindSelection, reset: resetSelection } = useBookSelection((doc) => {
  const context = currentContext();
  if (!context) return null;
  const range = doc.getSelection()?.rangeCount ? doc.getSelection()!.getRangeAt(0) : null;
  const locator = range ? locations.capture(doc, range, context.fraction) : null;
  return { ...noteHighlights.selectionContext(doc, context), ...(locator ? { locator } : {}) };
});
function inviteBook(book: BookDTO, fraction = book.id === activeBook.value?.id ? sliderValue.value : cachedProgress(book)) {
  const context = currentContext(book, fraction);
  if (context) {
    if (book.id !== activeBook.value?.id) context.chapter = "";
    const locator = book.id === activeBook.value?.id ? currentReadingLocation()?.locator : undefined;
    actions.value?.share({ ...context, ...(locator ? { locator } : {}) });
  }
}
async function showBookNoteLibrary() {
  if (noteSplit.value?.pending && !await noteSplit.value.finish()) return;
  const context = currentContext();
  if (context) void actions.value?.showNotes(context);
}
async function showBookFavorites() {
  if (noteSplit.value?.pending && !await noteSplit.value.finish()) return;
  actions.value?.showFavorites();
}
function jumpToLocation(location: BookLocation) {
  linkReturn.value = null;
  clearSelection();
  void quoteNavigation.jump(location);
}
async function openInvitation() {
  const target = invitation.value;
  if (!target) return;
  const book = books.value.find((item) => item.id === target.bookId);
  if (!book) { invitationNotice.value = "这本书已不在书架中"; return; }
  invitationNotice.value = "";
  if (activeBook.value?.id === book.id && readerOpen.value && !readerError.value) {
    if (target.commentary) {
      chromeVisible.value = true;
      settingsOpen.value = false;
      tocOpen.value = false;
      closeFootnote();
      if (view) applyLayout();
    }
    jumpToLocation(target);
    invitation.value = null;
  }
  else await openBook(book);
}
watch(() => props.initialLocation, (value) => {
  invitation.value = value ?? null;
  if (!shelfLoading.value) void openInvitation();
});

const emit = defineEmits<{
  (e: "close"): void;
  (e: "toggle-fullscreen"): void;
  (e: "open-scripture", lookup: BibleLookupDTO): void;
  (e: "play-narration", narration: BookNarration): void;
  (e: "refresh-narrations"): void;
  (e: "reading-change", activity: { active: boolean; bookTitle: string | null }): void;
}>();


const STYLE_KEY = "book-reader-style";
const LOCAL_PROGRESS_PREFIX = "book-progress.";

const books = ref<BookDTO[]>([]);
const { sort: shelfSort, sortedBooks, recordOpen, lastOpenedBookId } = useBookShelfSort(books, () => store.account?.id);
const shelfLoading = ref(true);
const shelfError = ref("");
const downloadError = ref("");
const fileDownloads = useBookFileDownload();
const fileDownloadBusyIds = fileDownloads.busyIds;
const fileDownloadError = fileDownloads.error;
const downloadStates = ref(new Map<number, BookDownloadState>());
const downloadProgress = ref(new Map<number, number>());

const readerOpen = ref(false);
const openingBook = ref(false);
const readerError = ref("");
const activeBook = ref<BookDTO | null>(null);
const shelfSettingsOpen = ref(false);
const shelfTab = ref<"activity" | "speech" | "narration" | null>(null);
const shelfTabs = [
  { id: "activity", label: "阅读情况" }, { id: "speech", label: "语音合成" }, { id: "narration", label: "解说管理" }
] as const;
const narrationInput = ref<HTMLInputElement | null>(null);
const narrationBusy = ref(false);
const narrationNotice = ref("");
const narrationUploadError = ref("");
let narrationTarget: BookDTO | null = null;

function playNarration(book: BookDTO) {
  const narration = props.narrations.get(book.id);
  if (narration) emit("play-narration", narration);
}

function uploadNarration(book: BookDTO) {
  if (!store.account?.isAdmin || narrationBusy.value) return;
  narrationTarget = book;
  narrationInput.value?.click();
}

async function onNarrationFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  const book = narrationTarget;
  input.value = "";
  narrationTarget = null;
  if (!file || !book || !store.account?.isAdmin || narrationBusy.value) return;
  narrationBusy.value = true;
  narrationUploadError.value = "";
  narrationNotice.value = "";
  try {
    const form = new FormData();
    form.append("file", file);
    await api(`/api/admin/books/${book.id}/narration`, { method: "PUT", body: form });
    narrationNotice.value = `《${book.title}》解说已保存`;
    emit("refresh-narrations");
  } catch (error) {
    narrationUploadError.value = error instanceof Error ? error.message : "解说上传失败";
  } finally {
    narrationBusy.value = false;
  }
}
function toggleShelfSettings() {
  shelfSettingsOpen.value = !shelfSettingsOpen.value;
  shelfTab.value = null;
}
watch(() => openingBook.value || !props.active || !store.account?.isAdmin, reset => {
  if (reset && shelfSettingsOpen.value) toggleShelfSettings();
});
const shelfSynthesis = useShelfAudiobookSynthesis(() => shelfTab.value === "speech" && !!store.account?.isAdmin && props.active
  && !readerOpen.value && !openingBook.value && !shelfLoading.value && !shelfError.value && books.value.length > 0);
const {
  books: synthesisBooks, globalStatus: synthesisGlobalStatus, selectionOpen: synthesisSelectionOpen,
  selectedIds: synthesisSelectedIds, selectionFull: synthesisSelectionFull, synthesisBusy, loading: synthesisLoading,
  error: synthesisError, notice: synthesisNotice
} = shelfSynthesis;
const audiobook = useAudiobook({
  book: () => activeBook.value,
  account: () => store.account?.id,
  active: () => props.active && readerOpen.value
});
const { open: audiobookOpen, enabled: audiobookEnabled } = audiobook;

const fixedLayout = ref(false);
const style = ref<ReaderStyle>(loadStyle());
const tocItems = ref<{ label: string; href: string; depth: number }[]>([]);
const tocOpen = ref(false);
const settingsOpen = ref(false);
const chromeVisible = ref(true);
const chapterLabel = ref("");
const progressLabel = ref("0%");
const sliderValue = ref(0);
const footnoteOpen = ref(false);
const linkReturn = ref<(() => Promise<unknown>) | null>(null);
const linkReturnBusy = ref(false);
const footnoteError = ref("");
const footnoteText = ref("");
const footnoteHost = ref<HTMLElement | null>(null);
const coverUrls = new Map<number, string>();

let openSequence = 0;
let openingController: AbortController | null = null;
let disposed = false;
const topBarElement = ref<HTMLElement | null>(null);
const readerElement = ref<HTMLElement | null>(null);
const panelStyle = useBookPanelGeometry(readerElement, topBarElement);
let view: FoliateView | null = null;
let continuousReader: ContinuousBookReader | null = null;
let epubBook: EpubBook | null = null;
let tocSectionLabels = new Map<number, string>();
let relocateHandler: ((event: Event) => void) | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let progressDirty = false;
type FootnoteView = HTMLElement & {
  renderer?: { setAttribute?(name: string, value: string): void; setStyles?(css: string): void };
};
const footnoteHandler = new FootnoteHandler();
let footnoteView: FootnoteView | null = null;
let footnoteScriptureLinks: ReturnType<typeof attachBookScriptureLinks>;
const scriptureLinks = new Map<Document, NonNullable<ReturnType<typeof attachBookScriptureLinks>>>();
const scriptureError = ref("");
let scriptureRequest: AbortController | null = null;
const footnoteParts = computed(() => {
  const text = footnoteText.value;
  const parts: { text: string; reference?: string }[] = [];
  let offset = 0;
  for (const { start, end, reference } of bookScriptureMatches(text)) {
    parts.push({ text: text.slice(offset, start) }, { text: text.slice(start, end), reference });
    offset = end;
  }
  parts.push({ text: text.slice(offset) });
  return parts;
});

async function openScripture(reference: string) {
  scriptureRequest?.abort();
  const request = new AbortController();
  scriptureRequest = request;
  scriptureError.value = "";
  try {
    const result = await api<{ result?: BibleLookupDTO }>(
      `/api/bible/lookup?reference=${encodeURIComponent(reference)}`, { signal: request.signal });
    if (request.signal.aborted) return;
    if (!result.result?.verses.length) throw new Error("经文未找到");
    closeFootnote();
    emit("open-scripture", result.result);
  } catch {
    if (!request.signal.aborted) scriptureError.value = `暂时无法打开 ${reference}，请再次点按重试`;
  } finally {
    if (scriptureRequest === request) scriptureRequest = null;
  }
}

watch(() => [props.active, props.scriptureSplit], ([active, split], [, wasSplit]) => {
  if (!active || (wasSplit && !split)) scriptureRequest?.abort();
});

function unbindScriptureLinks(doc: Document) {
  scriptureLinks.get(doc)?.destroy();
  scriptureLinks.delete(doc);
}

function bindScriptureLinks(doc: Document) {
  for (const previous of scriptureLinks.keys()) {
    if (previous !== doc && !previous.defaultView?.frameElement?.isConnected) unbindScriptureLinks(previous);
  }
  if (scriptureLinks.has(doc)) return;
  const links = attachBookScriptureLinks(doc, openScripture);
  if (links) scriptureLinks.set(doc, links);
}


function closeFootnote() {
  footnoteScriptureLinks?.destroy();
  footnoteScriptureLinks = undefined;
  footnoteView?.remove();
  footnoteView = null;
  footnoteOpen.value = false;
  footnoteError.value = "";
  footnoteText.value = "";
}

function openCurrentDocumentFootnote(doc: Document, anchor: Element, href: string): boolean {
  const targetId = bookFootnoteTargetId(anchor, href);
  const target = targetId ? doc.getElementById(targetId) : null;
  if (!target) return false;
  const copy = target.cloneNode(true) as Element;
  for (const backlink of copy.querySelectorAll("a")) {
    const types = backlink.getAttributeNS?.("http://www.idpf.org/2007/ops", "type")?.split(/\s+/) ?? [];
    const roles = backlink.getAttribute("role")?.split(/\s+/) ?? [];
    if (types.includes("backlink") || roles.includes("doc-backlink")) backlink.remove();
  }
  const text = copy.textContent?.replace(/\s+/g, " ").trim();
  if (!text) return false;
  closeFootnote();
  footnoteText.value = text;
  footnoteError.value = "";
  footnoteOpen.value = true;
  return true;
}

footnoteHandler.addEventListener("before-render", (event) => {
  const nextView = (event as CustomEvent<{ view: FootnoteView }>).detail.view;
  nextView.renderer?.setAttribute?.("flow", "scrolled");
  nextView.renderer?.setStyles?.(buildBookCSS(style.value, fixedLayout.value));
});

footnoteHandler.addEventListener("render", (event) => {
  const nextView = (event as CustomEvent<{ view: FootnoteView }>).detail.view;
  closeFootnote();
  footnoteView = nextView;
  const doc = (event as CustomEvent<{ target?: Node }>).detail.target?.ownerDocument;
  if (doc) {
    const links = attachBookScriptureLinks(doc, openScripture);
    footnoteScriptureLinks = links;
    doc.addEventListener("click", (click) => {
      if (!isLinkClick(click) && !hasTextSelection(doc)) links?.activate(click);
    });
  }
  footnoteError.value = "";
  footnoteOpen.value = true;
  void nextTick(() => {
    if (footnoteView === nextView) footnoteHost.value?.replaceChildren(nextView);
  });
});

function loadStyle(): ReaderStyle {
  try {
    const raw = localStorage.getItem(STYLE_KEY);
    if (raw) return readerStyleFromStored(JSON.parse(raw) as Partial<ReaderStyle>);
  } catch { /* 忽略损坏的本地配置 */ }
  return readerStyleFromStored(null);
}

function persistStyle() {
  localStorage.setItem(STYLE_KEY, JSON.stringify({ ...style.value, version: 1 }));
}

function localProgressKey(bookId: number) {
  return `${LOCAL_PROGRESS_PREFIX}${store.account?.id ?? "guest"}.${bookId}`;
}

function cachedProgress(book: BookDTO): number {
  if (book.progress !== null && book.progress !== undefined) return book.progress;
  const raw = localStorage.getItem(localProgressKey(book.id));
  const value = raw === null ? 0 : Number(raw);
  return Number.isFinite(value) && value > 0.005 && value < 0.995 ? value : 0;
}

const narrationBooks = computed(() => {
  return [...books.value].sort((a, b) => {
    const pa = cachedProgress(a);
    const pb = cachedProgress(b);
    const reading = (p: number) => p > 0.005 && p < 0.995;
    if (reading(pa) !== reading(pb)) return reading(pa) ? -1 : 1;
    return b.id - a.id;
  });
});

function coverUrl(book: BookDTO): string {
  let url = coverUrls.get(book.id);
  if (!url) {
    url = `${bookCoverUrl(book.id)}?v=${encodeURIComponent(book.coverName ?? "")}&token=${encodeURIComponent(getToken())}`;
    coverUrls.set(book.id, url);
  }
  return url;
}

async function loadShelf() {
  shelfLoading.value = true;
  shelfError.value = "";
  try {
    const res = await api<{ success: boolean; books: BookDTO[] }>("/api/books");
    books.value = res.books;
    for (const book of res.books) setDownloadState(book.id, "checking");
    await Promise.all(res.books.map(async (book) => {
      try {
        setDownloadState(book.id, await isBookDownloaded(book.id) ? "ready" : "needed");
      } catch {
        setDownloadState(book.id, "needed");
      }
    }));
  } catch (error) {
    shelfError.value = error instanceof Error ? error.message : "书架加载失败";
  } finally {
    shelfLoading.value = false;
  }
}

function setDownloadState(bookId: number, state: BookDownloadState) {
  const next = new Map(downloadStates.value);
  next.set(bookId, state);
  downloadStates.value = next;
}

function setDownloadProgress(bookId: number, progress: number) {
  const next = new Map(downloadProgress.value);
  next.set(bookId, Math.max(0, Math.min(1, progress)));
  downloadProgress.value = next;
}

function bookDownloadState(book: BookDTO): BookDownloadState {
  return downloadStates.value.get(book.id) ?? "checking";
}

function bookDownloadPercent(book: BookDTO): number {
  return Math.round((downloadProgress.value.get(book.id) ?? 0) * 100);
}

async function handleBookClick(book: BookDTO) { await openBook(book); }

async function removeDownload(book: BookDTO) {
  downloadError.value = "";
  try { await removeBookDownload(book.id); setDownloadState(book.id, "needed"); setDownloadProgress(book.id, 0); }
  catch (error) { downloadError.value = error instanceof Error ? error.message : "本地删除失败，请重试"; }
}
function shelfNotes(book: BookDTO) {
  const context = currentContext(book, cachedProgress(book));
  if (context) { context.chapter = ""; void actions.value?.showNotes(context); }
}

async function handleCacheClick(book: BookDTO) {
  const action = bookClickAction(bookDownloadState(book));
  if (action === "open") return;
  if (action === "wait") return;
  downloadError.value = "";
  setDownloadState(book.id, "downloading");
  setDownloadProgress(book.id, 0);
  try {
    await downloadBook(book.id, (loaded, total) => {
      const progress = total > 0 ? loaded / total : loaded / Math.max(1, book.fileSize);
      if (Math.round(progress * 100) !== bookDownloadPercent(book)) setDownloadProgress(book.id, progress);
    });
    setDownloadProgress(book.id, 1);
    setDownloadState(book.id, "ready");
  } catch (error) {
    setDownloadState(book.id, "error");
    downloadError.value = error instanceof Error ? error.message : "图书缓存失败，请重试";
  }
}

async function backToShelf() {
  if (noteSplit.value?.pending && !await noteSplit.value.finish()) return false;
  noteSplitOpen.value = false;
  closeBookView();
  readerOpen.value = false;
  openingBook.value = false;
  settingsOpen.value = false;
  activeBook.value = null;
  emit("reading-change", { active: false, bookTitle: null });
  void loadShelf();
  return true;
}

async function emitClose() {
  if (readerOpen.value && !await backToShelf()) return;
  emit("close");
}

function closeBookView() {
  flushProgress();
  preciseProgress.close();
  dismissedSyncConflict.value = null;
  ++openSequence;
  openingController?.abort();
  openingController = null;
  scriptureRequest?.abort();
  scriptureError.value = "";
  for (const doc of scriptureLinks.keys()) unbindScriptureLinks(doc);
  locations.reset();
  quoteNavigation.reset();
  noteHighlights.reset();
  resetSelection();
  closeFootnote();
  linkReturn.value = null;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (resizeTimer) {
    clearTimeout(resizeTimer);
    resizeTimer = null;
  }
  window.removeEventListener("resize", onReaderResize);
  if (view && relocateHandler) view.removeEventListener("relocate", relocateHandler);
  relocateHandler = null;
  lastPreloadIndex = -1;
  currentSection = 0;
  if (view) clearBookNeighborPreloads(view);
  if (view?.renderer?.getContents().length) view.close();
  view?.remove();
  view = null;
  continuousReader?.destroy();
  continuousReader = null;
  epubBook?.destroy?.();
  epubBook = null;
  tocSectionLabels = new Map();
  tocItems.value = [];
  chapterLabel.value = "";
  progressLabel.value = "0%";
  sliderValue.value = 0;
}

async function openBook(book: BookDTO, restoreLocation?: BookLocation) {
  if (noteSplit.value?.pending && !await noteSplit.value.finish()) return;
  closeBookView();
  const request = ++openSequence;
  const controller = new AbortController();
  openingController = controller;
  openingBook.value = true;
  readerOpen.value = false;
  readerError.value = "";
  activeBook.value = book;
  emit("reading-change", book.isPublished === false ? { active: false, bookTitle: null } : { active: true, bookTitle: book.title });
  try {
    await nextTick();
    if (disposed || request !== openSequence) return;

    const stage = bookStage.value;
    if (!stage) throw new Error("阅读器容器不可用");
    // 小书一次读取，避免跨境连接逐个请求 ZIP 目录和章节。
    const [loader, saved] = await Promise.all([
      createStreamingLoader(bookFileUrl(book.id), controller.signal, book.fileSize),
      preciseProgress.open(book.id),
      // The paginated reader and cross-chapter footnotes both create foliate-view.
      import("foliate-js/view.js")
    ]);
    if (disposed || request !== openSequence) return;
    // The catalog identifies the same EPUB even if reading progress is temporarily unavailable.
    locations.begin(restoreLocation?.locator, saved.publicationRevision ?? book.publicationRevision ?? null);
    const bookObject = await createEpubBook(loader);
    if (disposed || request !== openSequence) { bookObject.destroy?.(); return; }
    epubBook = bookObject;
    void noteHighlights.reload(book.id);

    const starts = sectionFractions(bookObject.sections);
    const sharedLocation = restoreLocation ?? (invitation.value?.bookId === book.id ? invitation.value : null) ?? saved.location;
    const restoreTarget = sharedLocation?.commentary ? commentaryFraction(starts, sharedLocation.commentary)
      : sharedLocation?.quote || sharedLocation?.locator ? sharedLocation.fraction
      : nudgeFromSectionBoundaries(starts, sharedLocation ? sharedLocation.fraction : cachedProgress(book));
    const metadata = bookObject.metadata ?? {};
    activeBookTitle.value = formatLang(metadata.title) || book.title;
    renderTOC(bookObject.toc ?? [], bookObject);

    if (bookObject.rendition?.layout === "pre-paginated") {
      style.value = { ...style.value, flow: "paginated" };
      fixedLayout.value = true;
    } else fixedLayout.value = false;
    if (style.value.flow === "scrolled") {
      const continuous = new ContinuousBookReader(bookObject, starts, {
        style: style.value,
        onDocumentLoad: onContinuousDocumentLoad,
        onDocumentUnload: (doc) => { locations.unbind(doc); quoteNavigation.unbind(doc); noteHighlights.unbind(doc); unbindSelection(doc); unbindScriptureLinks(doc); },
        onBackgroundError: (error) => { console.warn("相邻章节准备失败，可重新打开该章重试", error); },
        onRelocate: onContinuousRelocate,
        onScrollDirection: onContinuousScrollDirection
      });
      continuousReader = continuous;
      stage.append(continuous.element);
      await continuous.open(restoreTarget);
    } else {
      if (disposed || request !== openSequence) return;
      const element = document.createElement("foliate-view") as unknown as FoliateView;
      stage.append(element as unknown as Node);
      view = element;
      await element.open(bookObject);
      if (disposed || request !== openSequence) return;
      element.renderer.setAttribute("flow", "paginated");
      applyLayout();
      element.renderer.setStyles?.(buildBookCSS(style.value, fixedLayout.value));
      relocateHandler = (event) => onRelocate(event as CustomEvent<RelocateDetail>);
      element.addEventListener("relocate", relocateHandler);
      element.addEventListener("load", onViewLoad);
      element.addEventListener("link", onViewLink);

      if (sharedLocation?.commentary || restoreTarget > 0.005) {
        // 等首帧 relocate（首节渲染完成）再跳转；过早 goToFraction 会被吞掉
        await new Promise<void>((resolve) => {
          const done = () => {
            element.removeEventListener("relocate", done);
            resolve();
          };
          element.addEventListener("relocate", done);
          setTimeout(() => {
            element.removeEventListener("relocate", done);
            resolve();
          }, 4000);
        });
        if (disposed || request !== openSequence) return;
        await element.goToFraction(restoreTarget);
      } else {
        await element.renderer.next(); // 首页就绪后再开放阅读操作
      }
    }
    if (disposed || request !== openSequence) return;
    if (sharedLocation?.locator) await quoteNavigation.jump(sharedLocation);
    else if (sharedLocation) await quoteNavigation.highlight(sharedLocation);
    if (disposed || request !== openSequence) return;
    chromeVisible.value = settingsOpen.value || !!sharedLocation?.commentary || style.value.flow === "paginated";
    tocOpen.value = false;
    readerOpen.value = true;
    invitation.value = null;
    invitationNotice.value = "";
    recordOpen(book.id);
    if (style.value.flow === "paginated") window.addEventListener("resize", onReaderResize);
  } catch (error) {
    if (disposed || request !== openSequence) return;
    console.error(error);
    closeBookView();
    readerOpen.value = true;
    openingBook.value = false;
    readerError.value = error instanceof Error ? error.message : "图书打开失败";
    emit("reading-change", { active: false, bookTitle: null });
  } finally {
    if (request === openSequence) openingBook.value = false;
  }
}

const bookStage = ref<HTMLElement | null>(null);
let currentSection = 0;
const interact = useBookActivity(
  () => props.active && readerOpen.value && !openingBook.value && !readerError.value && canSplitNotes.value
    ? activeBook.value?.id : undefined,
  () => {
    if (settingsOpen.value || tocOpen.value || document.querySelector(".modal-shell")) return [];
    const stage = bookStage.value;
    if (continuousReader && stage && topBarElement.value && bottomBarElement.value) {
      const top = chromeVisible.value ? Math.max(0, topBarElement.value.offsetHeight - stage.offsetTop) : 0;
      const bottom = chromeVisible.value ? Math.max(0, stage.offsetTop + stage.clientHeight - bottomBarElement.value.offsetTop) : 0;
      return continuousReader.visibleSpans(top, bottom);
    }
    const renderer = view?.renderer;
    if (fixedLayout.value && epubBook) {
      return paginatedSpan(sectionFractions(epubBook.sections), currentSection, 1, 3);
    }
    if (!view || renderer?.page === undefined || renderer.pages === undefined) return [];
    return paginatedSpan(view.getSectionFractions(), currentSection, renderer.page, renderer.pages);
  }
);
const activeBookTitle = ref("");

function formatLang(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const first = record[Object.keys(record)[0] ?? ""];
    if (typeof first === "string") return first;
    if (first && typeof first === "object" && "name" in first) return String((first as { name: unknown }).name);
  }
  return "";
}

type RawTocItem = { label?: string; href?: string; subitems?: unknown[] };

function renderTOC(toc: RawTocItem[], book?: EpubBook) {
  const items: { label: string; href: string; depth: number }[] = [];
  tocSectionLabels = new Map();
  const walk = (list: unknown[], depth: number) => {
    for (const raw of list ?? []) {
      const item = raw as RawTocItem;
      items.push({ label: item.label ?? "（无题）", href: item.href ?? "", depth });
      if (item.href && !tocSectionLabels.has(book?.resolveHref?.(item.href)?.index ?? -1)) {
        const index = book?.resolveHref?.(item.href)?.index;
        if (index !== undefined && index !== null) tocSectionLabels.set(index, item.label ?? "");
      }
      walk(item.subitems ?? [], depth + 1);
    }
  };
  walk(toc, 0);
  tocItems.value = items;
}

function showNavigationError(cause: unknown) {
  readerError.value = cause instanceof Error ? cause.message : "章节加载失败，请重试";
}

function jumpTo(href: string) {
  linkReturn.value = null;
  quoteNavigation.clear();
  tocOpen.value = false;
  if (continuousReader) void continuousReader.goToHref(href).catch(showNavigationError);
  else void view?.goTo(href);
}

type RelocateDetail = {
  index?: number;
  fraction: number;
  range: Range;
  // foliate-view 重新抛出的事件用 section.current 表示节号，此时 fraction 已是全书比例
  section?: { current?: number };
};

function onRelocate(event: CustomEvent<RelocateDetail>) {
  if (!view) return;
  const detail = event.detail;
  const index = detail.section?.current ?? detail.index ?? 0;
  currentSection = index;
  interact();
  const { range } = detail;
  const starts = view.getSectionFractions();
  const global = style.value.flow === "paginated" && view.renderer.page !== undefined && view.renderer.pages !== undefined
    ? paginatedBookFraction(starts, index, view.renderer.page, view.renderer.pages)
    : detail.section?.current !== null && detail.section?.current !== undefined
    ? Math.max(0, Math.min(0.9999, detail.fraction))
    : globalFraction(starts, index, detail.fraction);
  sliderValue.value = global;
  progressLabel.value = `${Math.round(global * 100)}%`;
  try {
    const { tocItem } = (view as unknown as {
      getProgressOf(index: number, range: Range): { tocItem?: { label?: string; href?: string } | null } | null;
    }).getProgressOf(index, range) ?? {};
    chapterLabel.value = tocItem?.label ?? "";
  } catch { /* 章节定位失败不阻塞阅读 */ }
  scheduleSave(global);
  noteHighlights.refresh();
  // 预取相邻章：滚动/翻节进入下一章时内容已在缓存里，避免白屏闪烁
  if (index !== lastPreloadIndex) {
    lastPreloadIndex = index;
    preloadAdjacentSections(view, index);
  }
}

function onContinuousRelocate(location: ContinuousReaderLocation) {
  interact();
  sliderValue.value = location.globalFraction;
  progressLabel.value = `${Math.round(location.globalFraction * 100)}%`;
  chapterLabel.value = tocSectionLabels.get(location.index) ?? chapterLabel.value;
  scheduleSave(location.globalFraction);
}

function onContinuousScrollDirection(direction: "down" | "up") {
  quoteNavigation.releaseLocation();
  if (settingsOpen.value) return;
  if (direction === "down" && chromeVisible.value) {
    chromeVisible.value = false;
    settingsOpen.value = false;
  } else if (direction === "up" && !chromeVisible.value) {
    chromeVisible.value = true;
  }
}

function onContinuousDocumentLoad(doc: Document, index: number) {
  doc.addEventListener("pointerdown", interact, { passive: true });
  locations.bind(doc, index);
  audiobook.bind(doc, locations.sectionHref(index));
  quoteNavigation.bind(doc, index);
  noteHighlights.bind(doc, index);
  bindSelection(doc);
  bindScriptureLinks(doc);
  doc.addEventListener("click", (event) => {
    if (consumeSuppressedDocumentClick()) {
      event.preventDefault();
      return;
    }
    const anchor = (event.target as Element | null)?.closest?.("a[href]");
    if (anchor) {
      const rawHref = anchor.getAttribute("href");
      if (!rawHref) return;
      event.preventDefault();
      if (rawHref.startsWith("#") && openCurrentDocumentFootnote(doc, anchor, rawHref)) return;
      const href = epubBook?.sections[index]?.resolveHref?.(rawHref) ?? rawHref;
      followBookLink(anchor, href, index);
      return;
    }
    if (hasTextSelection(doc) || scriptureLinks.get(doc)?.activate(event) || audiobook.handleClick(doc, event)) return;
    toggleChrome();
  });
  bindDocumentTouch(doc);
}

function scheduleSave(global: number) {
  if (openingBook.value) return;
  const book = activeBook.value;
  if (!book) return;
  localStorage.setItem(localProgressKey(book.id), String(global));
  progressDirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flushProgress(), 1500);
}

function flushProgress() {
  const book = activeBook.value;
  if (!book || !progressDirty || openingBook.value) return;
  progressDirty = false;
  const position = currentReadingLocation() ?? { bookId: book.id, fraction: sliderValue.value };
  preciseProgress.record(position);
  void preciseProgress.flush();
}
function resolveProgress(choice: "local" | "remote") {
  const location = preciseProgress.resolve(choice);
  if (location) jumpToLocation(location);
}
window.addEventListener("pagehide", flushProgress);

// 边距/版式变化时同步 foliate 布局三件套。margin 只管上下页边距且必须带单位；
// 左右留白由 max-inline-size + gap 决定（见 readerLayoutMetrics），
// 其中 gap 在分页模式是栏间距、滚动模式是正文两侧 padding。
function applyLayout() {
  if (!view) return;
  const stage = bookStage.value;
  // Keep connectors out of a second text column on wide pages.
  const singleColumn = noteSplitOpen.value && canSplitNotes.value;
  const metrics = readerLayoutMetrics(style.value, stage?.clientWidth ?? 0, stage?.clientHeight ?? 0, singleColumn);
  view.renderer.setAttribute("max-column-count", singleColumn ? "1" : "2");
  // A paginated page cannot be scrolled out from under the toolbar.
  const commentary = props.initialLocation?.commentary && props.initialLocation.bookId === activeBook.value?.id;
  const toolbar = (singleColumn || commentary) && stage && topBarElement.value
    ? Math.min(stage.clientHeight / 5, Math.max(
      topBarElement.value.offsetHeight - stage.offsetTop,
      commentary && bottomBarElement.value ? stage.offsetTop + stage.clientHeight - bottomBarElement.value.offsetTop : 0
    )) : 0;
  view.renderer.setAttribute("margin", `${Math.max(metrics.margin, toolbar)}px`);
  view.renderer.setAttribute("max-inline-size", `${metrics.maxInlineSize}px`);
  view.renderer.setAttribute("gap", `${metrics.gapPct}%`);
  noteHighlights.refresh();
}

let resizeTimer: ReturnType<typeof setTimeout> | null = null;
function onReaderResize() {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = null;
  if (!view || !props.active) return;
  resizeTimer = setTimeout(() => {
    resizeTimer = null;
    if (view && props.active) applyLayout();
  }, 150);
}
watch(() => [props.split, props.active, noteSplitOpen.value, noteWidth.value], onReaderResize, { flush: "post" });

function applyStyle() {
  persistStyle();
  continuousReader?.setStyle(style.value);
  if (!fixedLayout.value) for (const { doc } of view?.renderer.getContents() ?? []) applyBookTypography(doc, style.value);
  view?.renderer.setStyles?.(buildBookCSS(style.value, fixedLayout.value));
  footnoteView?.renderer?.setStyles?.(buildBookCSS(style.value, fixedLayout.value));
  for (const links of scriptureLinks.values()) links.refresh();
  footnoteScriptureLinks?.refresh();
  noteHighlights.refresh();
}

function setTheme(theme: ReaderStyle["theme"]) {
  style.value = { ...style.value, theme };
  applyStyle();
}

async function setFlow(flow: ReaderStyle["flow"]) {
  if (style.value.flow === flow || fixedLayout.value) return;
  if (noteSplit.value?.pending && !await noteSplit.value.finish()) return;
  style.value = { ...style.value, flow };
  persistStyle();
  const location = currentReadingLocation();
  const book = activeBook.value;
  if (book) void openBook(book, location);
}

function stepFont(delta: number) {
  const fontPct = Math.max(70, Math.min(200, style.value.fontPct + delta));
  style.value = { ...style.value, fontPct };
  applyStyle();
}

function stepSpacing(delta: number) {
  const spacing = Math.round(Math.max(1.2, Math.min(2.4, style.value.spacing + delta)) * 10) / 10;
  style.value = { ...style.value, spacing };
  applyStyle();
}

function stepMargin(delta: number) {
  const margin = Math.max(16, Math.min(96, style.value.margin + delta));
  style.value = { ...style.value, margin };
  // 滚动版式的边距来自注入 iframe 的 CSS，分页版式则来自 foliate 布局属性。
  // 两条链路都要更新，不能只刷新分页器。
  applyStyle();
  applyLayout();
}

// ---- 内容区交互 ----
// iframe 内的 wheel/touch/click 事件不会冒泡到父文档，外层覆盖层或 capture 监听都收不到；
// 因此所有内容区交互都挂在章节文档上（foliate-view 的 load 事件逐节派发）。
// 链接点击交给 foliate 自带的 link 处理（内部跳转/外链打开），这里只处理空白区点按。

function isLinkClick(event: MouseEvent): boolean {
  const target = event.target as Element | null;
  return !!target?.closest?.("a[href]");
}

function hasTextSelection(doc: Document): boolean {
  const selection = doc.getSelection?.();
  return !!selection && selection.rangeCount > 0 && !selection.isCollapsed;
}

function toggleChrome() {
  chromeVisible.value = !chromeVisible.value;
  if (!chromeVisible.value) settingsOpen.value = false;
}

function pageBy(direction: 1 | -1) {
  quoteNavigation.releaseLocation();
  const target = view as unknown as { goLeft?(): void; goRight?(): void } | null;
  if (!target) return;
  if (direction > 0) target.goRight?.();
  else target.goLeft?.();
}

// 点按分区：分页时左右翻页、中间显示/隐藏控制栏；滚动时点按切换控制栏
function onDocClick(doc: Document, event: MouseEvent) {
  if (!view || openingBook.value) return;
  if (consumeSuppressedDocumentClick()) {
    event.preventDefault();
    return;
  }
  if (isLinkClick(event)) return;
  if (hasTextSelection(doc) || scriptureLinks.get(doc)?.activate(event) || audiobook.handleClick(doc, event)) return; // 选中文字后不翻页
  const width = doc.defaultView?.innerWidth ?? 1;
  const ratio = event.clientX / width;
  const action = bookTapAction(style.value.flow, ratio);
  if (action === "previous") pageBy(-1);
  else if (action === "next") pageBy(1);
  else toggleChrome();
}

// 滚动版式跨节：原生滚动到本节底部/顶部就停住，越过边界时接管翻节。
// renderer.next()/prev() 自带锁定与节内滚动处理，到节尾再调用即翻入下一节。
function chainScrolledSection(event: { preventDefault(): void }, direction: 1 | -1) {
  if (!view) return;
  event.preventDefault();
  if (direction > 0) void view.renderer.next();
  else void view.renderer.prev();
}

function onDocWheel(event: WheelEvent) {
  quoteNavigation.releaseLocation();
  if (!view) return;
  const renderer = view.renderer;
  if (style.value.flow === "scrolled") {
    // 沉浸阅读：向下滚隐藏控制栏、向上滚显示
    if (event.deltaY > 4 && chromeVisible.value) {
      chromeVisible.value = false;
      settingsOpen.value = false;
    } else if (event.deltaY < -4 && !chromeVisible.value) {
      chromeVisible.value = true;
    }
    const nearBottom = renderer.viewSize - renderer.end <= 8;
    const nearTop = renderer.start <= 8;
    if (event.deltaY > 0 && nearBottom) chainScrolledSection(event, 1);
    else if (event.deltaY < 0 && nearTop) chainScrolledSection(event, -1);
    return;
  }
  // 分页：滚轮按阈值翻页，翻页间隙忽略连续滚动（触控板会连续派发 delta）
  const now = Date.now();
  if (now < pageWheelLockUntil) return;
  pageWheelAccum += Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  if (Math.abs(pageWheelAccum) >= 80) {
    const direction = pageWheelAccum > 0 ? 1 : -1;
    pageWheelAccum = 0;
    pageWheelLockUntil = now + 400;
    pageBy(direction);
  }
}

let lastPreloadIndex = -1;
let pageWheelAccum = 0;
let pageWheelLockUntil = 0;
let docTouchY: number | null = null;
let docTouchStartX: number | null = null;
let docTouchStartY: number | null = null;
let docTouchDragged = false;
let suppressDocumentClickUntil = 0;

function onDocTouchStart(event: TouchEvent) {
  quoteNavigation.releaseLocation();
  const touch = event.touches[0];
  docTouchY = touch?.clientY ?? null;
  docTouchStartX = touch?.clientX ?? null;
  docTouchStartY = touch?.clientY ?? null;
  docTouchDragged = false;
  // 新的一次点按不应继承上一次滚动留下的点击抑制窗口。
  suppressDocumentClickUntil = 0;
}

// 滚动版式的触摸跨节；分页的滑动手势由 foliate 分页器自带处理（带速度吸附）
function onDocTouchMove(event: TouchEvent) {
  if (docTouchY === null || docTouchStartX === null || docTouchStartY === null) return;
  const touch = event.touches[0];
  const x = touch?.clientX ?? docTouchStartX;
  const y = event.touches[0]?.clientY ?? docTouchY;
  const dy = docTouchY - y;
  docTouchY = y;
  if (isBookTouchDrag(x - docTouchStartX, y - docTouchStartY)) docTouchDragged = true;
  if (style.value.flow !== "scrolled" || !view) return;
  const renderer = view.renderer;
  const nearBottom = renderer.viewSize - renderer.end <= 8;
  const nearTop = renderer.start <= 8;
  if (dy > 8 && nearBottom) chainScrolledSection(event, 1);
  else if (dy < -8 && nearTop) chainScrolledSection(event, -1);
}

function onDocTouchEnd() {
  if (docTouchDragged) suppressDocumentClickUntil = performance.now() + 700;
  docTouchY = null;
  docTouchStartX = null;
  docTouchStartY = null;
  docTouchDragged = false;
}

function consumeSuppressedDocumentClick(): boolean {
  if (performance.now() > suppressDocumentClickUntil) return false;
  suppressDocumentClickUntil = 0;
  return true;
}

function bindDocumentTouch(doc: Document) {
  doc.addEventListener("touchstart", onDocTouchStart, { passive: true });
  doc.addEventListener("touchmove", onDocTouchMove, { passive: false });
  doc.addEventListener("touchend", onDocTouchEnd, { passive: true });
  doc.addEventListener("touchcancel", onDocTouchEnd, { passive: true });
}

function followBookLink(anchor: Element, href: string, index: number) {
  if (!epubBook) return;
  const resolution = resolveBookLink(epubBook, footnoteHandler, anchor, href);
  if (resolution.kind === "footnote") {
    void resolution.task.catch(() => {
      footnoteError.value = "这个脚注暂时无法显示";
      footnoteOpen.value = true;
    });
  } else if (resolution.kind === "external") {
    window.open(href, "_blank", "noopener");
  } else if (continuousReader) {
    const reader = continuousReader;
    const returnToSource = href.includes("#") ? reader.captureLinkReturn(index) : null;
    void reader.goToHref(href).then(navigated => {
      if (navigated && continuousReader === reader) linkReturn.value = returnToSource;
    }).catch(showNavigationError);
  }
}

async function returnFromBookLink() {
  const restore = linkReturn.value;
  if (!restore || linkReturnBusy.value) return;
  linkReturnBusy.value = true;
  try {
    if (await restore() && linkReturn.value === restore) linkReturn.value = null;
  } catch (error) {
    showNavigationError(error);
  } finally {
    linkReturnBusy.value = false;
  }
}

function onViewLink(event: Event) {
  if (!epubBook) return;
  const detail = (event as CustomEvent<{ a: Element; href: string }>).detail;
  const ownerDocument = detail.a.ownerDocument;
  const rawHref = detail.a.getAttribute("href") ?? "";
  if (ownerDocument && rawHref.startsWith("#") && openCurrentDocumentFootnote(ownerDocument, detail.a, rawHref)) {
    event.preventDefault();
    return;
  }
  const resolution = resolveBookLink(epubBook, footnoteHandler, detail.a, detail.href);
  if (resolution.kind === "navigate" && view) {
    const reader = view;
    const cfi = detail.href.includes("#") ? reader.lastLocation?.cfi : undefined;
    if (!cfi) {
      linkReturn.value = null;
      return;
    }
    event.preventDefault();
    // Foliate scrolls to the clicked element in its next focus frame.
    // Navigate after that callback so it cannot restore the source page.
    requestAnimationFrame(() => {
      if (view !== reader) return;
      void reader.goTo(detail.href).then(navigated => {
        if (navigated && view === reader) linkReturn.value = () => reader.goTo(cfi);
      }).catch(showNavigationError);
    });
    return;
  }
  if (resolution.kind !== "footnote") return;
  event.preventDefault();
  void resolution.task.catch(() => {
    footnoteError.value = "这个脚注暂时无法显示";
    footnoteOpen.value = true;
  });
}

// iframe 之外的页边留白区：点按/滚轮同样生效（iframe 内事件不会冒泡到这里，两套监听互不重复）
function onStageZoneClick(event: MouseEvent) {
  if (!view || openingBook.value) return;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const ratio = (event.clientX - rect.left) / rect.width;
  const action = bookTapAction(style.value.flow, ratio);
  if (action === "previous") pageBy(-1);
  else if (action === "next") pageBy(1);
  else toggleChrome();
}

function onViewLoad(event: Event) {
  const detail = (event as CustomEvent<{ doc?: Document; index?: number }>).detail;
  const doc = detail?.doc;
  if (!doc) return;
  if (!fixedLayout.value) applyBookTypography(doc, style.value);
  doc.addEventListener("pointerdown", interact, { passive: true });
  locations.bind(doc, detail.index ?? 0);
  audiobook.bind(doc, locations.sectionHref(detail.index ?? 0));
  quoteNavigation.bind(doc, detail.index ?? 0);
  noteHighlights.bind(doc, detail.index ?? 0);
  bindSelection(doc);
  bindScriptureLinks(doc);
  doc.addEventListener("click", (e) => onDocClick(doc, e));
  doc.addEventListener("wheel", onDocWheel, { passive: false });
  bindDocumentTouch(doc);
}

function onSliderInput(event: Event) {
  linkReturn.value = null;
  quoteNavigation.clear();
  const value = Number((event.target as HTMLInputElement).value);
  if (continuousReader) void continuousReader.goToFraction(value).catch(showNavigationError);
  else void view?.goToFraction(value).catch(showNavigationError);
}

function onKeydown(event: KeyboardEvent) {
  if (!props.active || !readerOpen.value || document.querySelector(".modal-shell") || (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
  if (props.split && !(event.target instanceof Node && readerElement.value?.contains(event.target))) return;
  const target = view as unknown as { goLeft?(): void; goRight?(): void } | null;
  if (event.key === "ArrowLeft") target?.goLeft?.();
  else if (event.key === "ArrowRight") target?.goRight?.();
  else if (event.key === "Escape") {
    if (footnoteOpen.value) closeFootnote();
    else if (settingsOpen.value) settingsOpen.value = false;
    else if (tocOpen.value) tocOpen.value = false;
    else if (noteSplitOpen.value) void toggleNoteSplit();
    else void backToShelf();
  }
}

watch(() => readerOpen.value && props.active, (active) => {
  if (active) document.addEventListener("keydown", onKeydown);
  else document.removeEventListener("keydown", onKeydown);
});

void loadShelf().then(() => {
  if (invitation.value) { void openInvitation(); return; }
  // 返回图书室自动打开上次读的书；进度恢复走既有 cachedProgress 逻辑。
  // 书被删除（不在书架）时留在书架页。
  const book = books.value.find(b => b.id === lastOpenedBookId.value);
  if (book && bookDownloadState(book) === "ready") void openBook(book);
});

onBeforeUnmount(() => {
  window.removeEventListener("pagehide", flushProgress);
  disposed = true;
  document.removeEventListener("keydown", onKeydown);
  closeBookView();
});

defineExpose({ reload: loadShelf });
</script>

<template>
  <section id="book-workspace" class="book-workspace" :class="{ split }" data-book-workspace>
    <!-- 书架 -->
    <div v-if="!readerOpen && !openingBook" class="book-shelf" @keydown.esc="shelfSettingsOpen && toggleShelfSettings()">
      <header class="book-topbar">
        <button class="book-topbar-btn" type="button" @click="emitClose"><X :size="19" /> 关闭</button>
        <strong class="book-topbar-title">图书室</strong>
        <div class="book-topbar-actions">
          <button v-if="store.account?.isAdmin" class="book-topbar-btn book-layout-btn" type="button"
            aria-label="图书室设置" title="图书室设置" :aria-expanded="shelfSettingsOpen" @click="toggleShelfSettings">
            <Settings :size="19" />
          </button>
          <span class="book-topbar-hint">{{ books.length ? `${books.length} 本` : "" }}</span>
          <button v-if="splitAvailable" class="book-topbar-btn book-layout-btn" type="button" :aria-label="fullscreenLabel" :title="fullscreenLabel" @click="emit('toggle-fullscreen')">
            <Maximize2 v-if="split" :size="19" /><Minimize2 v-else :size="19" />
          </button>
        </div>
      </header>
      <nav v-if="shelfSettingsOpen && store.account?.isAdmin" class="shelf-settings" aria-label="图书室设置">
        <button v-for="tab in shelfTabs" :key="tab.id" type="button"
          :aria-pressed="shelfTab === tab.id" :disabled="synthesisBusy" @click="shelfTab = tab.id">
          {{ tab.label }}
        </button>
      </nav>
      <BookActivityPanel v-if="shelfTab === 'activity' && store.account?.isAdmin" />
      <div v-else-if="shelfLoading" class="book-shelf-state"><LoaderCircle class="book-spin" :size="22" /> 正在打开书架…</div>
      <div v-else-if="shelfError" class="book-shelf-state error">
        <p>{{ shelfError }}</p>
        <button class="book-btn" type="button" @click="loadShelf">重试</button>
      </div>
      <div v-else-if="!books.length" class="book-shelf-state">
        <p>还没有图书</p>
        <p class="book-shelf-sub">管理员可在「管理 → 图书」上传 EPUB 图书</p>
      </div>
      <input v-if="store.account?.isAdmin" ref="narrationInput" type="file" hidden accept=".mp3,.m4a,audio/mpeg,audio/mp4"
        aria-label="选择图书解说音频" @change="onNarrationFile" />
      <p v-if="narrationUploadError" class="book-download-error" role="alert">{{ narrationUploadError }}</p>
      <p v-if="narrationBusy || narrationNotice" class="book-invitation-notice" role="status">{{ narrationBusy ? "正在上传解说…" : narrationNotice }}</p>
      <p v-if="narrationError && shelfTab !== 'activity'" class="book-download-error" role="alert">
        {{ narrationError }} <button class="book-btn" type="button" @click="emit('refresh-narrations')">重试</button>
      </p>
      <BookNarrationManager v-if="shelfTab === 'narration' && store.account?.isAdmin && !shelfLoading && !shelfError"
        :books="narrationBooks" :narrations="narrations" :upload-busy="narrationBusy"
        @upload="uploadNarration" @play="playNarration" @refresh="emit('refresh-narrations')" />
      <p v-if="downloadError || fileDownloadError" class="book-download-error" role="alert">{{ downloadError || fileDownloadError }}</p>
      <p v-if="invitationNotice" class="book-invitation-notice" role="status">{{ invitationNotice }}</p>
      <div v-if="synthesisLoading || synthesisBooks.size || synthesisError" class="book-synthesis-tools">
        <p v-if="synthesisLoading" role="status">正在读取语音合成状态…</p>
        <p v-if="synthesisError" role="alert">{{ synthesisError }}</p>
        <button v-if="synthesisError" class="book-btn" type="button" :disabled="synthesisBusy" @click="shelfSynthesis.reload">刷新语音合成状态</button>
        <template v-if="synthesisBooks.size">
          <template v-if="synthesisSelectionOpen">
            <span role="status">{{ synthesisSelectionFull ? '已达到本次选择上限' : `已选 ${synthesisSelectedIds.size} 本` }}</span>
            <button class="book-btn" type="button" :disabled="synthesisBusy || !synthesisSelectedIds.size" @click="shelfSynthesis.save([...synthesisSelectedIds], true)">开启所选</button>
            <button class="book-btn" type="button" :disabled="synthesisBusy || !synthesisSelectedIds.size" @click="shelfSynthesis.save([...synthesisSelectedIds], false)">关闭所选</button>
            <button class="book-btn" type="button" :disabled="synthesisBusy" @click="shelfSynthesis.cancelSelection">取消</button>
          </template>
          <button v-else class="book-btn" type="button" :disabled="synthesisBusy" @click="synthesisSelectionOpen = true">批量设置语音合成</button>
          <p v-if="synthesisGlobalStatus === 'disabled'">语音合成总开关已关闭。已有音频仍可播放。</p>
          <p v-if="synthesisGlobalStatus === 'missing-key'">当前合成服务尚未配置 API Key。已有音频仍可播放。</p>
          <p v-if="synthesisBusy || synthesisNotice" role="status">{{ synthesisBusy ? '正在保存语音合成设置…' : synthesisNotice }}</p>
        </template>
      </div>
      <template v-if="shelfTab !== 'activity' && shelfTab !== 'narration' && !shelfLoading && !shelfError && books.length">
        <label class="book-shelf-sort">
          排序
          <select v-model="shelfSort" aria-label="图书排序">
            <option value="upload">上传顺序</option>
            <option value="recent">阅读先后</option>
            <option value="name">名称</option>
          </select>
        </label>
        <div class="book-shelf-grid">
          <BookShelfItem v-for="book in sortedBooks" :key="book.id" :book="book" :cover-url="coverUrl(book)" :progress="cachedProgress(book)"
            :state="bookDownloadState(book)" :percent="bookDownloadPercent(book)" :notes-account-id="canSplitNotes ? store.account?.id : undefined"
            :has-narration="narrations.has(book.id)" :can-upload-narration="!!store.account?.isAdmin" :narration-busy="narrationBusy"
            @play-narration="playNarration(book)" @upload-narration="uploadNarration(book)"
            :file-download-busy="fileDownloadBusyIds.has(book.id)" :synthesis-enabled="synthesisBooks.get(book.id)" :synthesis-paused="synthesisGlobalStatus !== 'enabled'"
            :selection-open="synthesisSelectionOpen" :selected="synthesisSelectedIds.has(book.id)"
            :synthesis-busy="synthesisBusy" :selection-full="synthesisSelectionFull"
            @select="shelfSynthesis.toggleSelected(book.id)" @synthesis="shelfSynthesis.save([book.id], $event)"
            @open="handleBookClick(book)" @invite="inviteBook(book)" @cache="handleCacheClick(book)" @download="fileDownloads.download(book)" @remove="removeDownload(book)" @notes="shelfNotes(book)" @notes-imported="noteHighlights.reload(book.id)" />
        </div>
      </template>
    </div>

    <!-- 阅读器 -->
    <div
      v-if="readerOpen || openingBook"
      ref="readerElement" @pointerdown.capture="interact" @keydown.capture="interact"
      class="book-reader" :class="{ accompanied: noteSplitOpen && canSplitNotes }"
      :data-theme="style.theme"
      :style="[noteSplitStyle, { '--book-scripture-link-color': READER_THEMES[style.theme].scriptureLink }]"
    >
      <div ref="bookStage" class="book-stage" @click="onStageZoneClick" @wheel="onDocWheel"></div>
      <button
        v-if="style.flow === 'paginated'"
        class="book-page-zone previous"
        type="button"
        tabindex="-1"
        aria-label="上一页"
        @click.stop="pageBy(-1)"
      ></button>
      <button
        v-if="style.flow === 'paginated'"
        class="book-page-zone next"
        type="button"
        tabindex="-1"
        aria-label="下一页"
        @click.stop="pageBy(1)"
      ></button>

      <header ref="topBarElement" class="book-bar book-top" :class="{ 'bar-hidden': !chromeVisible }">
        <div class="book-top-main">
        <button class="book-bar-btn" type="button" @click="backToShelf">‹ 书架</button>
        <div class="book-reader-title">
          <strong>{{ activeBookTitle }}</strong>
          <small>{{ chapterLabel }}</small>
        </div>
        <div class="book-bar-group">
          <button class="book-bar-btn" type="button" :aria-label="'Aa 阅读设置'" @click="settingsOpen = !settingsOpen">Aa</button>
          <button class="book-bar-btn" type="button" :aria-label="'目录'" @click="tocOpen = true"><ListTree :size="17" /></button>
          <button v-if="splitAvailable" class="book-bar-btn" type="button" :aria-label="fullscreenLabel" :title="fullscreenLabel" @click="emit('toggle-fullscreen')">
            <Maximize2 v-if="split" :size="19" /><Minimize2 v-else :size="19" />
          </button>
          <button v-if="initialLocation?.commentary && initialLocation.bookId === activeBook?.id" class="book-bar-btn" type="button" aria-label="关闭注释" @click="emitClose"><X :size="17" /></button>
          <button v-else class="book-bar-btn" type="button" @click="emitClose"><MessagesSquare :size="17" /> 聊天室</button>
        </div>
        </div>
        <BookReaderPresence v-if="activeBook" :book-title="activeBook.title" :readers="readers ?? []" />
      </header>

      <footer ref="bottomBarElement" class="book-bar book-bottom" :class="{ 'bar-hidden': !chromeVisible }">
        <BookAudiobookControls v-if="audiobookOpen" :audio="audiobook" />
        <div class="book-footer-main">
          <button v-if="audiobookEnabled" class="book-bar-btn" type="button" aria-label="有声书" :aria-expanded="audiobookOpen" @click="audiobook.toggle"><Headphones :size="17" /></button>
          <button class="book-bar-btn" type="button" aria-label="图书收藏夹" @click="showBookFavorites"><Heart :size="17" /></button>
          <button v-if="canSplitNotes" class="book-bar-btn" :class="{ active: noteSplitOpen }" type="button"
            aria-label="我的阅读笔记" :aria-pressed="noteSplitOpen" @click="toggleNoteSplit"><NotebookPen :size="17" /></button>
          <button class="book-bar-btn" type="button" v-if="activeBook?.isPublished !== false" aria-label="从这里邀请共读" @click="activeBook && inviteBook(activeBook, sliderValue)"><Send :size="17" /></button>
        <span class="book-progress-label">{{ progressLabel }}</span>
        <input type="range" min="0" max="1" step="0.001" :value="sliderValue" aria-label="阅读进度" @input="onSliderInput" />
        </div>
      </footer>

      <BookNoteSplit v-if="noteSplitOpen && canSplitNotes && bookStage && topBarElement && bottomBarElement && readerOpen && activeBook"
        ref="noteSplit" :key="`${store.account?.id}:${activeBook.id}`" :book-id="activeBook.id" :source="noteHighlights" :stage="bookStage"
        :top-bar="topBarElement" :bottom-bar="bottomBarElement" :chrome="chromeVisible" :active="active" :width="noteWidth"
        @resize="noteWidth = $event" @close="toggleNoteSplit" @library="showBookNoteLibrary" @edit="actions?.editNote($event)" />

      <button v-if="linkReturn" type="button" class="book-bar-btn book-link-return" :disabled="linkReturnBusy" @click="returnFromBookLink">
        <ArrowLeft :size="18" aria-hidden="true" />返回原处
      </button>

      <div v-if="footnoteOpen" class="book-footnote-backdrop" v-backdrop-click="closeFootnote">
        <section class="book-footnote" role="dialog" aria-modal="true" aria-label="脚注">
          <header class="book-footnote-head">
            <strong>脚注</strong>
            <button class="book-bar-btn" type="button" @click="closeFootnote"><ArrowLeft :size="18" aria-hidden="true" />返回正文</button>
          </header>
          <div v-if="footnoteError" class="book-footnote-error">{{ footnoteError }}</div>
          <div v-else-if="footnoteText" class="book-footnote-text">
            <template v-for="(part, index) in footnoteParts" :key="index">
              <button v-if="part.reference" type="button" class="book-footnote-scripture" @click="openScripture(part.reference)">{{ part.text }}</button>
              <template v-else>{{ part.text }}</template>
            </template>
          </div>
          <div v-else ref="footnoteHost" class="book-footnote-content"></div>
          <p v-if="scriptureError" class="book-footnote-scripture-error" role="status">{{ scriptureError }}</p>
        </section>
      </div>

      <div v-if="settingsOpen" class="book-settings" :style="panelStyle" data-book-settings role="dialog" aria-label="阅读设置">
        <button class="book-bar-btn" type="button" aria-label="关闭阅读设置" @click="settingsOpen = false"><X :size="18" />关闭</button>
        <small v-if="canSplitNotes" class="activity-info">管理员可查看阅读时长、已读区间和上次位置。</small>
        <p v-if="fixedLayout" role="status">此书为固定版式，保留原书排版。</p>
        <fieldset :disabled="fixedLayout" class="book-typesetting">
        <div class="book-settings-row">
          <span>字号</span>
          <button class="book-bar-btn bordered" type="button" :aria-label="'缩小字号'" @click="stepFont(-10)"><Minus :size="14" /></button>
          <span class="book-font-pct">{{ style.fontPct }}%</span>
          <button class="book-bar-btn bordered" type="button" :aria-label="'放大字号'" @click="stepFont(10)"><Plus :size="14" /></button>
        </div>
        <div class="book-settings-row">
          <span>行距</span>
          <button class="book-bar-btn bordered" type="button" :aria-label="'减小行距'" @click="stepSpacing(-0.2)"><Minus :size="14" /></button>
          <span class="book-font-pct">{{ style.spacing.toFixed(1) }}</span>
          <button class="book-bar-btn bordered" type="button" :aria-label="'增大行距'" @click="stepSpacing(0.2)"><Plus :size="14" /></button>
        </div>
        <div class="book-settings-row">
          <span>边距</span>
          <button class="book-bar-btn bordered" type="button" :aria-label="'减小边距'" @click="stepMargin(-16)"><Minus :size="14" /></button>
          <span class="book-font-pct">{{ style.margin }}</span>
          <button class="book-bar-btn bordered" type="button" :aria-label="'增大边距'" @click="stepMargin(16)"><Plus :size="14" /></button>
        </div>
        </fieldset>
        <div class="book-settings-row" role="radiogroup" aria-label="主题">
          <span>主题</span>
          <button
            v-for="(theme, key) in READER_THEMES"
            :key="key"
            class="book-bar-btn bordered"
            :class="{ active: style.theme === key }"
            type="button"
            @click="setTheme(key)"
          >{{ theme.label }}</button>
        </div>
        <div class="book-settings-row" role="radiogroup" aria-label="版式">
          <span>版式</span>
          <button :disabled="fixedLayout" class="book-bar-btn bordered" :class="{ active: style.flow === 'paginated' }" type="button" @click="setFlow('paginated')">分页</button>
          <button :disabled="fixedLayout" class="book-bar-btn bordered" :class="{ active: style.flow === 'scrolled' }" type="button" @click="setFlow('scrolled')">滚动</button>
        </div>
      </div>

      <aside v-if="tocOpen" class="book-toc" data-book-toc>
        <header class="book-toc-head">目录</header>
        <div class="book-toc-list">
          <button
            v-for="(item, i) in tocItems"
            :key="i"
            class="book-toc-item"
            :data-depth="item.depth"
            type="button"
            @click="jumpTo(item.href)"
          >{{ item.label }}</button>
        </div>
      </aside>
      <div v-if="tocOpen" class="book-toc-dim" @click="tocOpen = false"></div>

      <div v-if="openingBook" class="book-loading"><LoaderCircle class="book-spin" :size="22" /> 正在打开…</div>
      <div v-else-if="readerError" class="book-loading error">
        <p>{{ readerError }}</p>
        <button class="book-btn" type="button" @click="activeBook && openBook(activeBook)">重试</button>
      </div>
      <p v-if="!footnoteOpen && (scriptureError || navigationNotice)" class="book-navigation-notice" role="status">{{ scriptureError || navigationNotice }}</p>
      <div v-if="syncConflictVisible" class="book-sync-notice" role="alert">
        另一设备已更新阅读位置。本机位置已保留。
        <button type="button" @click="resolveProgress('local')">保留本机位置</button>
        <button type="button" @click="resolveProgress('remote')">使用另一设备位置</button>
        <button type="button" @click="dismissedSyncConflict = syncConflictKey">稍后处理</button>
      </div>
      <div v-else-if="syncState.status === 'offline'" class="book-sync-notice" role="status">阅读位置已保存在本机，联网后重试。<button type="button" @click="preciseProgress.flush()">重试同步</button></div>
      <div v-else-if="syncState.status === 'storage-error'" class="book-sync-notice" role="alert">本机存储空间不足，阅读位置尚未安全保存。请联网同步后再关闭。</div>
      <div v-else-if="syncState.status === 'revision-mismatch'" class="book-sync-notice" role="alert">图书版本已变化，旧地址未同步。请重新打开图书并选择新的阅读位置。</div>
      <p v-if="noteHighlightsError" class="book-note-load-error" role="alert">{{ noteHighlightsError }} <button @click="noteHighlights.reload()">重试读取笔记</button></p>
    </div>
    <BookReadingActions ref="actions" :selection="selection" :can-share-book="id => books.some(book => book.id === id && book.isPublished !== false)" :active-channel-id="activeChannelId ?? null" @clear="clearSelection" @jump="jumpToLocation" @notes-changed="noteHighlights.reload" @favorites-changed="noteHighlights.reload()" />
  </section>
</template>

<style scoped>
.book-workspace {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  flex-direction: column;
  background: var(--skin-bookshelf, #f4f1ea);
  color: var(--skin-bookshelf-text, #33302a);
}
.book-workspace.split { position: relative; inset: auto; grid-column: 1; grid-row: 1; min-width: 0; min-height: 0; z-index: 5; }

/* ---------- 书架 ---------- */
.book-shelf { min-height: 0; flex: 1; display: flex; flex-direction: column; }
.book-topbar {
  min-height: calc(54px + var(--safe-top, 0px));
  padding: var(--safe-top, 0px) 14px 0;
  display: grid;
  grid-template-columns: minmax(84px, 1fr) auto minmax(84px, 1fr);
  align-items: center;
  border-bottom: 1px solid var(--line);
  color: var(--skin-header-text, inherit);
  background: var(--skin-header, rgba(250, 247, 240, .96));
}
.book-topbar-btn {
  justify-self: start;
  border: 0;
  background: transparent;
  color: var(--skin-header-text, var(--text));
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-weight: 700;
  padding: 10px 0;
  cursor: pointer;
}
.book-topbar-title { font-size: 17px; font-weight: 800; }
.book-topbar-hint { justify-self: end; color: inherit; opacity: .75; font-size: 12px; }
.book-topbar-actions { justify-self: end; display: flex; align-items: center; gap: 8px; }
.book-layout-btn { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border-radius: 8px; }
.book-layout-btn:hover { background: rgba(90, 72, 50, .08); }
.book-shelf-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--skin-bookshelf-text, #8a765c);
  font-size: 14px;
}
.book-shelf-state.error { color: #a33; }
.book-shelf-sub { font-size: 12px; color: inherit; opacity: .8; }
.book-download-error {
  margin: 12px max(16px, calc((100% - 980px) / 2)) 0;
  padding: 9px 12px;
  border-radius: 9px;
  color: #9b2c2c;
  background: #fff0ed;
  font-size: 13px;
}
.shelf-settings { display: flex; justify-content: center; gap: 6px; padding: 8px; border-bottom: 1px solid var(--line); }
.shelf-settings button { font: inherit; color: inherit; background: transparent; border: 0; border-radius: 9px; padding: 10px 18px; cursor: pointer; }
.shelf-settings button[aria-pressed="true"] { background: #285f58; color: white; }
.book-synthesis-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 8px max(16px, calc((100% - 980px) / 2));
  font-size: 13px;
}
.book-synthesis-tools p { margin: 0; }
.book-synthesis-tools [role="alert"] { flex-basis: 100%; }
.book-synthesis-tools .book-btn { min-height: 44px; padding: 6px 10px; }
.book-synthesis-tools .book-btn:disabled { opacity: .6; cursor: default; }
.book-shelf-sort {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  padding: 6px max(16px, calc((100% - 980px) / 2)) 0;
  font-size: 14px;
}
.book-shelf-sort select {
  /* Native macOS WebKit selects ignore min-height alone. */
  height: max(44px, 2em);
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--skin-header, #faf7f0);
  color: var(--skin-header-text, inherit);
  font: inherit;
}
.book-shelf-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  gap: 22px 14px;
  padding: 12px max(16px, calc((100% - 980px) / 2)) calc(36px + var(--safe-bottom, 0px));
  align-content: start;
}
.book-invitation-notice { padding: 12px; background: #f7efdf; color: #70583b; }
.book-reader { container: reader / inline-size; position: absolute; inset: 0; display: flex; flex-direction: column; }
.book-reader[data-theme="light"] { background: #ffffff; color: #1c1c1e; }
.book-reader[data-theme="sepia"] { background: #f7f0e0; color: #3f3222; }
.book-reader[data-theme="dark"] { background: #161617; color: #e5e5ea; }
.book-stage { position: absolute; inset: var(--safe-top, 0px) calc(var(--safe-right, 0px) + var(--note-width, 0px)) var(--safe-bottom, 0px) var(--safe-left, 0px); }
@container reader (max-width: 700px) {
  .accompanied .book-stage, .accompanied .book-page-zone {
    bottom: calc(38% + var(--safe-bottom, 0px)); right: var(--safe-right, 0px);
  }
  .accompanied .book-page-zone.previous { right: auto; }
  .accompanied .book-page-zone.next { right: var(--safe-right, 0px); }
}
.book-note-load-error { position: absolute; z-index: 40; top: calc(64px + var(--safe-top, 0px)); left: 12px; right: 12px; padding: 8px; border-radius: 6px; background: #fff0ed; color: #9b2c2c; }
.book-stage :deep(foliate-view) { width: 100%; height: 100%; display: block; }
.book-stage :deep(.book-continuous-scroll) { position: absolute; inset: 0; overflow-y: auto; overscroll-behavior: contain; }
.book-stage :deep(.book-continuous-section) { width: 100%; min-height: 1px; }
.book-stage :deep(.book-continuous-frame) { display: block; width: 100%; min-height: 1px; border: 0; }
.book-page-zone {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 10;
  width: 16px;
  border: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
}
.book-page-zone.previous { left: 0; }
.book-page-zone.next { right: var(--note-width, 0px); }
/* 阅读器控制条与书架顶栏同一套暖纸视觉：同底色、同分隔线、同按钮字色 */
.book-bar {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(250, 247, 240, .96);
  backdrop-filter: blur(14px);
  transition: transform .2s ease, opacity .2s ease;
}
.book-top { top: 0; flex-direction: column; align-items: stretch; padding: calc(8px + var(--safe-top, 0px)) 12px 8px; border-bottom: 1px solid rgba(90, 72, 50, .14); }
.book-top-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
.book-footer-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
.book-bottom { bottom: 0; flex-direction: column; align-items: stretch; padding: 8px 12px calc(8px + var(--safe-bottom, 0px)); border-top: 1px solid rgba(90, 72, 50, .14); }
.book-reader[data-theme="dark"] .book-bar { background: rgba(38, 33, 28, .94); }
.book-reader[data-theme="dark"] .book-top { border-bottom-color: rgba(232, 221, 201, .16); }
.book-reader[data-theme="dark"] .book-bottom { border-top-color: rgba(232, 221, 201, .16); }
.book-bar.bar-hidden { opacity: 0; pointer-events: none; }
.book-top.bar-hidden { transform: translateY(-100%); }
.book-bottom.bar-hidden { transform: translateY(100%); }
.book-bar-btn {
  min-width: 44px;
  min-height: 44px;
  justify-content: center;
  border: 0;
  background: none;
  color: #6d573d;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  padding: 6px 8px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.book-reader[data-theme="dark"] .book-bar-btn { color: #d9cbb6; }
.book-bar-btn.bordered { border: 1px solid rgba(90, 72, 50, .25); font-weight: 400; }
.book-reader[data-theme="dark"] .book-bar-btn.bordered { border-color: rgba(232, 221, 201, .22); }
.book-bar-btn.active { background: #6d573d; color: #fff; border-color: transparent; }
.book-reader[data-theme="dark"] .book-bar-btn.active { background: #e8ddc9; color: #26211c; }
.book-reader-title { flex: 1; min-width: 0; text-align: center; }
.book-reader-title strong { display: block; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.book-reader-title small { display: block; font-size: 11.5px; color: #97836a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.book-reader[data-theme="dark"] .book-reader-title small { color: #a89a86; }
.book-bar-group { display: flex; align-items: center; gap: 4px; }
.book-progress-label { font-size: 12px; color: #97836a; width: 42px; text-align: right; font-variant-numeric: tabular-nums; }
.book-reader[data-theme="dark"] .book-progress-label { color: #a89a86; }
.book-bottom input { flex: 1; min-width: 0; }
.book-bottom { container-type: inline-size; }
@container (max-width: 400px) {
  .book-footer-main { gap: 2px; }
  .book-footer-main .book-bar-btn { min-width: 38px; }
}

.book-link-return {
  position: absolute;
  z-index: 30;
  bottom: calc(72px + var(--safe-bottom, 0px));
  left: calc(12px + var(--safe-left, 0px));
  background: #faf7f0;
  box-shadow: 0 2px 12px #0003;
}
.book-reader[data-theme="dark"] .book-link-return { background: #26211c; }
.book-footnote-backdrop {
  position: absolute;
  inset: 0;
  z-index: 55;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 20px 14px calc(20px + var(--safe-bottom, 0px));
  background: rgba(0, 0, 0, .26);
}
.book-footnote {
  width: min(560px, 100%);
  max-height: min(62vh, 520px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(90, 72, 50, .14);
  border-radius: 16px;
  background: #faf7f0;
  color: #2f2922;
  box-shadow: 0 18px 54px rgba(0, 0, 0, .24);
}
.book-reader[data-theme="dark"] .book-footnote { background: #26211c; color: #e8ddc9; border-color: rgba(232, 221, 201, .16); }
.book-footnote-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 10px 8px 16px; border-bottom: 1px solid rgba(90, 72, 50, .12); }
.book-reader[data-theme="dark"] .book-footnote-head { border-bottom-color: rgba(232, 221, 201, .14); }
.book-footnote-content { min-height: 110px; height: min(40vh, 360px); }
.book-footnote-content :deep(foliate-view) { display: block; width: 100%; height: 100%; }
.book-footnote-text { overflow-y: auto; padding: 18px; line-height: 1.65; white-space: pre-wrap; }
.book-footnote-error { padding: 24px 18px; color: #a33; text-align: center; }

.book-typesetting { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.book-footnote-scripture-error { margin: 0; padding: 8px 18px; color: #a33; font-size: 13px; }
.book-footnote-scripture { padding: 0; border: 0; background: none; color: var(--book-scripture-link-color); font: inherit; text-decoration: none; cursor: pointer; }
.book-navigation-notice { position: absolute; bottom: calc(66px + var(--safe-bottom, 0px)); left: 16px; right: 16px; z-index: 25; padding: 8px 12px; border-radius: 8px; background: #f7edcfee; color: #60421f; pointer-events: none; font-size: 13px; }
.book-sync-notice { position: absolute; top: calc(76px + var(--safe-top, 0px)); left: 12px; right: 12px; z-index: 32; padding: 8px; background: #fff7e8; color: #60421f; border-radius: 8px; font-size: 13px; }
.book-sync-notice button { min-height: 44px; margin: 4px; padding: 4px 8px; font: inherit; }
.book-settings {
  position: absolute;
  right: 12px;
  top: var(--book-panel-top, 80px);
  max-height: var(--book-panel-height, 65%);
  max-width: calc(100% - 24px);
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  z-index: 40;
  background: rgba(250, 247, 240, .97);
  backdrop-filter: blur(14px);
  border-radius: 12px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, .16);
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 232px;
}
.book-reader[data-theme="dark"] .book-settings { background: rgba(38, 33, 28, .97); }
.book-settings-row { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.book-settings-row > span:first-child { width: 34px; color: #97836a; }
.book-reader[data-theme="dark"] .book-settings-row > span:first-child { color: #a89a86; }
.book-font-pct { flex: 1; text-align: center; font-variant-numeric: tabular-nums; }

.book-toc {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  width: min(320px, 86vw);
  background: #fff;
  box-shadow: -4px 0 24px rgba(0, 0, 0, .14);
  display: flex;
  flex-direction: column;
}
.book-reader[data-theme="dark"] .book-toc { background: #26211c; color: #e8ddc9; }
.book-toc-head { padding: calc(16px + var(--safe-top, 0px)) 16px 10px; font-weight: 800; font-size: 16px; border-bottom: 1px solid rgba(0, 0, 0, .07); }
.book-toc-list { overflow-y: auto; padding: 6px 0 calc(20px + var(--safe-bottom, 0px)); }
.book-toc-item {
  display: block;
  width: 100%;
  text-align: left;
  border: 0;
  background: none;
  padding: 9px 16px;
  font: inherit;
  font-size: 14px;
  color: inherit;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.book-toc-item[data-depth="1"] { padding-left: 32px; }
.book-toc-item[data-depth="2"] { padding-left: 48px; }
.book-toc-dim { position: absolute; inset: 0; z-index: 45; background: rgba(0, 0, 0, .25); }

.book-loading {
  position: absolute;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: inherit;
  color: #8a8a8e;
  font-size: 14px;
}
.book-loading.error { color: #a33; }
.book-btn { border: 1px solid rgba(0, 0, 0, .14); border-radius: 8px; background: #fff; color: #2f7de1; padding: 8px 18px; font: inherit; cursor: pointer; }
.book-spin { animation: book-reader-spin 1s linear infinite; }
@keyframes book-reader-spin { to { transform: rotate(360deg); } }

@media (min-width: 900px) {
  .book-shelf-grid { grid-template-columns: repeat(auto-fill, minmax(146px, 1fr)); }
}

.book-reader[data-theme="bear"] { color: #adbfbe; background: #0b3640; color-scheme: dark; }
.book-reader[data-theme="bear"] :is(.book-bar, .book-settings, .book-toc, .book-footnote, .book-link-return) {
  background: #103f49; color: #c2d2cf; border-color: #345b63;
}
.book-reader[data-theme="bear"] :is(.book-bar-btn, .book-toc-item, .book-toc-head) { color: #c2d2cf; border-color: #42636b; }
.book-reader[data-theme="bear"] :is(.book-progress-label, .book-reader-title small, .book-settings-row > span:first-child) { color: #a0bfbd; }
.book-reader[data-theme="bear"] .book-bar-btn.active { color: #0b3640; background: #94d2c4; }
.book-reader[data-theme="bear"] input { accent-color: #94d2c4; }
.activity-info { max-width: 245px; font-size: 12px; line-height: 1.5; }
.book-settings-row[aria-label="主题"] { flex-wrap: wrap; }
</style>
