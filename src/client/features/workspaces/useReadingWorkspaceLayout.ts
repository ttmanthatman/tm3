import { computed, onScopeDispose, ref, watch, type Ref } from "vue";
import { getAppViewportHeight, readAppViewport, subscribeAppViewport } from "../../viewport";

export type ReadingPanel = "bible" | "study" | "book" | "chat";
export const READING_PANELS: { id: ReadingPanel; label: string }[] = [
  { id: "bible", label: "圣经" }, { id: "study", label: "查经" },
  { id: "book", label: "书架" }, { id: "chat", label: "聊天" }
];
export const READING_ARRANGEMENTS = [
  { id: "grid", label: "自动排列" }, { id: "columns", label: "横向排列" }, { id: "rows", label: "纵向排列" },
  { id: "side-stack", label: "一左两右" }
] as const;
export type ReadingArrangement = typeof READING_ARRANGEMENTS[number]["id"];
const DEFAULT_PANEL_ORDER = READING_PANELS.map(panel => panel.id);
type Rect = { left: number; top: number; width: number; height: number };

export function readingPanelRects(panels: ReadingPanel[], arrangement: ReadingArrangement, width: number, height: number, column: number, row: number): Partial<Record<ReadingPanel, Rect>> {
  const rects: Partial<Record<ReadingPanel, Rect>> = {};
  const count = panels.length;
  for (const [index, panel] of panels.entries()) {
    let rect: Rect;
    if (count === 1) rect = { left: 0, top: 0, width, height };
    else if (arrangement === "rows") {
      const first = height * row, rest = (height - first) / (count - 1);
      rect = { left: 0, top: index ? first + (index - 1) * rest : 0, width, height: index ? rest : first };
    } else if (arrangement === "columns" || count === 2) {
      const first = width * column, rest = (width - first) / (count - 1);
      rect = { left: index ? first + (index - 1) * rest : 0, top: 0, width: index ? rest : first, height };
    } else if (count === 3 && arrangement !== "side-stack") {
      const first = width * column * 2 / 3;
      const rest = (width - first) / 2;
      rect = { left: index ? first + (index - 1) * rest : 0, top: 0, width: index ? rest : first, height };
    } else {
      const left = index === 0 || (count === 4 && index === 2);
      const full = count === 3 && left;
      const bottom = count === 4 ? index >= 2 : index === 2;
      rect = { left: left ? 0 : width * column, top: bottom ? height * row : 0,
        width: width * (left ? column : 1 - column), height: full ? height : height * (bottom ? 1 - row : row) };
    }
    rects[panel] = rect;
  }
  return rects;
}

export function useReadingWorkspaceLayout(options: {
  accountId: () => number | undefined; bibleOpen: Ref<boolean>; bookOpen: Ref<boolean>;
  splitAvailable: Ref<boolean>; viewportWidth: Ref<number>; studyOpen: Ref<boolean>;
}) {
  const studyOpen = options.studyOpen, chatOpen = ref(true);
  const arrangement = ref<ReadingArrangement>("grid");
  const columnRatio = ref(.5), rowRatio = ref(.5);
  const fullscreen = ref<ReadingPanel | null>(null), mobilePanel = ref<ReadingPanel>("chat");
  const height = ref(getAppViewportHeight(readAppViewport()));
  const panelOrder = ref([...DEFAULT_PANEL_ORDER]);
  const customOrder = computed(() => panelOrder.value.some((panel, index) => panel !== DEFAULT_PANEL_ORDER[index]));
  const scriptureSplitRequested = ref(false);
  const scriptureOrder = ref<ReadingPanel[]>(["book", "bible"]);
  const scriptureArrangement = ref<ReadingArrangement | null>(null);
  const scriptureSplit = computed(() => scriptureSplitRequested.value && options.bibleOpen.value && options.bookOpen.value);
  const panels = computed(() => panelOrder.value.filter(isOpen));
  const displayedPanels = computed(() => scriptureSplit.value ? scriptureOrder.value : panels.value);
  const displayedArrangement = computed(() => {
    if (scriptureSplit.value) {
      if (!options.splitAvailable.value) return "rows";
      return scriptureArrangement.value ?? "columns";
    }
    if (arrangement.value === "side-stack" && displayedPanels.value.length !== 3) return "grid";
    return arrangement.value;
  });
  const active = computed(() => scriptureSplit.value || options.bookOpen.value || studyOpen.value || !chatOpen.value
    || arrangement.value !== "grid" || customOrder.value || fullscreen.value !== null);
  const single = computed(() => fullscreen.value || (!options.splitAvailable.value && !scriptureSplit.value ? mobilePanel.value : null));
  const rects = computed(() => {
    const width = options.viewportWidth.value, contentHeight = Math.max(0, height.value);
    const layout = readingPanelRects(displayedPanels.value, displayedArrangement.value, width, contentHeight, columnRatio.value, rowRatio.value);
    const full = { left: 0, top: 0, width, height: contentHeight };
    if (!options.splitAvailable.value && !scriptureSplit.value) for (const panel of panels.value) layout[panel] = full;
    if (single.value) layout[single.value] = full;
    return layout;
  });
  const multiple = computed(() => active.value && !single.value && displayedPanels.value.length > 1);
  function isOpen(panel: ReadingPanel): boolean {
    return { bible: options.bibleOpen.value, book: options.bookOpen.value, study: studyOpen.value, chat: chatOpen.value }[panel];
  }
  function visible(panel: ReadingPanel) { return displayedPanels.value.includes(panel) && (!single.value || single.value === panel); }
  function panelStyle(panel: ReadingPanel) {
    const rect = rects.value[panel];
    if (!active.value || !rect) return {};
    return { '--panel-left': `${rect.left}px`, '--panel-top': `${rect.top}px`, '--panel-width': `${rect.width}px`, '--panel-height': `${rect.height}px` };
  }
  const shellStyle = computed(() => {
    const chat = rects.value.chat;
    return active.value && chat ? { '--chat-left': `${chat.left}px`, '--chat-top': `${chat.top}px`, '--chat-width': `${chat.width}px`, '--chat-height': `${chat.height}px` } : {};
  });
  function focus(panel: ReadingPanel) {
    scriptureSplitRequested.value = false;
    fullscreen.value = null;
    mobilePanel.value = panel;
  }
  function showScriptureSplit() {
    if (!scriptureSplit.value) {
      scriptureOrder.value = ["book", "bible"];
      scriptureArrangement.value = null;
    }
    fullscreen.value = null;
    mobilePanel.value = "book";
    scriptureSplitRequested.value = true;
  }
  function setArrangement(value: ReadingArrangement) {
    if (scriptureSplit.value) {
      if (value === "side-stack") return;
      scriptureArrangement.value = value;
    } else {
      arrangement.value = value;
    }
    fullscreen.value = null;
  }
  function swapPanels(first: ReadingPanel, second: ReadingPanel) {
    if (first === second || !displayedPanels.value.includes(first) || !displayedPanels.value.includes(second)) return;
    const order = scriptureSplit.value ? scriptureOrder : panelOrder;
    const next = [...order.value];
    const firstIndex = next.indexOf(first), secondIndex = next.indexOf(second);
    next[firstIndex] = second;
    next[secondIndex] = first;
    order.value = next;
  }
  function revealChat() { chatOpen.value = true; focus("chat"); }
  function toggleFullscreen(panel: ReadingPanel) { fullscreen.value = fullscreen.value === panel ? null : panel; }
  function close(panel: ReadingPanel) {
    const returnToBook = scriptureSplit.value && panel === "bible";
    if (panel === "bible" || panel === "book") scriptureSplitRequested.value = false;
    if (panel === "bible") options.bibleOpen.value = false;
    if (panel === "book") options.bookOpen.value = false;
    if (panel === "study") studyOpen.value = false;
    if (panel === "chat") chatOpen.value = false;
    fullscreen.value = null;
    mobilePanel.value = returnToBook ? "book" : panels.value.at(-1) ?? "chat";
    if (!panels.value.length) chatOpen.value = true;
  }
  function resize(axis: "column" | "row", ratio: number) {
    const extent = axis === "column" ? options.viewportWidth.value : height.value;
    const min = Math.max(.2, Math.min(.4, (axis === "column" ? 280 : 180) / Math.max(1, extent)));
    (axis === "column" ? columnRatio : rowRatio).value = Math.max(min, Math.min(1 - min, ratio));
  }
  const resizeWindow = () => { height.value = getAppViewportHeight(readAppViewport()); };
  onScopeDispose(subscribeAppViewport(resizeWindow));
  watch(options.accountId, id => {
    scriptureSplitRequested.value = false;
    fullscreen.value = null; mobilePanel.value = "chat";
    studyOpen.value = false; options.bookOpen.value = false; chatOpen.value = true;
    arrangement.value = "grid"; columnRatio.value = .5; rowRatio.value = .5;
    panelOrder.value = [...DEFAULT_PANEL_ORDER];
    if (!id) return;
    try {
      const stored = JSON.parse(localStorage.getItem(`team-chat-reading-layout:${id}`) || "null");
      if (!stored || stored.version !== 1) return;
      options.bibleOpen.value = stored.bible === true;
      options.bookOpen.value = stored.book === true;
      studyOpen.value = stored.study === true;
      chatOpen.value = stored.chat !== false;
      if (READING_ARRANGEMENTS.some(item => item.id === stored.arrangement)) arrangement.value = stored.arrangement;
      const order: unknown = stored.order;
      if (Array.isArray(order) && order.length === DEFAULT_PANEL_ORDER.length && DEFAULT_PANEL_ORDER.every(panel => order.includes(panel))) {
        panelOrder.value = order;
      }
      if (typeof stored.column === "number" && Number.isFinite(stored.column)) resize("column", stored.column);
      if (typeof stored.row === "number" && Number.isFinite(stored.row)) resize("row", stored.row);
      if (!panels.value.length) chatOpen.value = true;
    } catch { /* An unavailable or outdated local preference uses the defaults. */ }
  }, { immediate: true });
  watch(panels, current => {
    if (!current.includes("bible") || !current.includes("book")) scriptureSplitRequested.value = false;
    if (!current.length) { revealChat(); return; }
    if (!current.includes(mobilePanel.value)) mobilePanel.value = current.at(-1) ?? "chat";
    if (fullscreen.value && !current.includes(fullscreen.value)) fullscreen.value = null;
  }, { immediate: true });
  watch([panels, panelOrder, arrangement, columnRatio, rowRatio], () => {
    const id = options.accountId();
    if (!id) return;
    try {
      localStorage.setItem(`team-chat-reading-layout:${id}`, JSON.stringify({ version: 1,
        bible: options.bibleOpen.value, book: options.bookOpen.value, study: studyOpen.value, chat: chatOpen.value,
        arrangement: arrangement.value, order: panelOrder.value, column: columnRatio.value, row: rowRatio.value }));
    } catch { /* The current layout remains usable when local storage is unavailable. */ }
  });
  return { studyOpen, chatOpen, arrangement, columnRatio, rowRatio, fullscreen, mobilePanel, panels, active, multiple,
    height, rects, shellStyle, isOpen, visible, panelStyle, focus, revealChat, toggleFullscreen, close, resize,
    scriptureSplit, displayedArrangement, displayedPanels, customOrder, showScriptureSplit, setArrangement, swapPanels };
}
