import assert from "node:assert/strict";
import test from "node:test";
import { createEdgeSwipeDrawer, type EdgeSwipeDrawerOptions } from "./edgeSwipeDrawer.js";

const SHELL_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36 ChangLiao/1.2";
const WEB_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36";

interface RecordedTouch {
  type: "touchstart" | "touchmove" | "touchend" | "touchcancel";
  prevented: number;
}

function fakeDoc() {
  const listeners = new Map<
    string,
    Array<{ handler: (event: TouchEvent) => void; passive: boolean }>
  >();
  const doc = {
    addEventListener: (
      type: string,
      handler: (event: TouchEvent) => void,
      options?: { passive?: boolean }
    ) => {
      const rows = listeners.get(type) ?? [];
      rows.push({ handler, passive: !!options?.passive });
      listeners.set(type, rows);
    },
    removeEventListener: (type: string, handler: (event: TouchEvent) => void) => {
      const rows = (listeners.get(type) ?? []).filter((row) => row.handler !== handler);
      listeners.set(type, rows);
    },
    documentElement: { clientWidth: 390 },
    dispatch(type: RecordedTouch["type"], event: TouchEvent): RecordedTouch {
      const rows = listeners.get(type) ?? [];
      for (const row of rows) row.handler(event);
      const prevented = (event as TouchEvent & { __prevented?: number }).__prevented ?? 0;
      return { type, prevented };
    },
    listenerTypes: () => Array.from(listeners.keys()),
    listenerCount: (type: string) => (listeners.get(type) ?? []).length
  };
  return doc;
}

function fakeWin(userAgent: string, extra: Record<string, unknown> = {}): Window {
  return {
    navigator: { userAgent },
    innerWidth: 390,
    matchMedia: (query: string) => ({ matches: query === "(max-width: 760px)", media: query }),
    ...extra
  } as unknown as Window;
}

function fakePane(width = 300): { pane: HTMLElement; containsTarget: { value: boolean } } {
  const containsTarget = { value: false };
  const pane = {
    getBoundingClientRect: () => ({ width }),
    contains: () => containsTarget.value
  } as unknown as HTMLElement;
  return { pane, containsTarget };
}

function touch(options: {
  x: number;
  y?: number;
  touches?: number;
  changed?: boolean;
  target?: EventTarget | null;
  timeStamp?: number;
}): TouchEvent {
  const point = { clientX: options.x, clientY: options.y ?? 0 };
  const single = [point];
  const multi = [point, point];
  const count = options.touches ?? 1;
  const event = {
    touches: count === 1 ? single : multi,
    changedTouches: options.changed === false ? [] : [point],
    target: options.target ?? null,
    timeStamp: options.timeStamp ?? 0,
    __prevented: 0,
    preventDefault: () => {
      event.__prevented += 1;
    }
  };
  return event as unknown as TouchEvent;
}

interface Harness {
  doc: ReturnType<typeof fakeDoc>;
  win: Window;
  pane: HTMLElement;
  containsTarget: { value: boolean };
  moves: number[];
  settles: boolean[];
  aborted: number;
  bibleCancels: number;
  enabled: { value: boolean };
  open: { value: boolean };
  attach: () => void;
  detach: () => void;
}

function harness(userAgent = SHELL_UA, overrides: Partial<EdgeSwipeDrawerOptions> = {}): Harness {
  const doc = fakeDoc();
  const { pane, containsTarget } = fakePane();
  const state: Harness = {
    doc,
    win: fakeWin(userAgent),
    pane,
    containsTarget,
    moves: [],
    settles: [],
    aborted: 0,
    bibleCancels: 0,
    enabled: { value: true },
    open: { value: false },
    attach: () => {},
    detach: () => {}
  };
  const drawer = createEdgeSwipeDrawer({
    enabled: () => state.enabled.value,
    isOpen: () => state.open.value,
    paneEl: () => state.pane,
    onMove: (progress) => state.moves.push(progress),
    onSettle: (open) => state.settles.push(open),
    onAbort: () => {
      state.aborted += 1;
    },
    cancelBibleSwipe: () => {
      state.bibleCancels += 1;
    },
    doc: doc as unknown as Document,
    win: state.win,
    ...overrides
  });
  state.attach = () => drawer.attach();
  state.detach = () => drawer.detach();
  return state;
}

function swipe(
  h: Harness,
  points: Array<{ x: number; y?: number; t: number }>,
  startTarget?: EventTarget | null,
  end?: { x: number; y?: number; t: number }
) {
  h.doc.dispatch(
    "touchstart",
    touch({
      x: points[0].x,
      y: points[0].y ?? 0,
      timeStamp: points[0].t,
      target: startTarget ?? null
    })
  );
  const moves = end ? points.slice(1) : points.slice(1, -1);
  for (const point of moves) {
    h.doc.dispatch("touchmove", touch({ x: point.x, y: point.y ?? 0, timeStamp: point.t }));
  }
  const last = end ?? points[points.length - 1];
  h.doc.dispatch("touchend", touch({ x: last.x, y: last.y ?? 0, timeStamp: last.t }));
}

test("attaches listeners with touchmove non-passive only in the ChangLiao shell", () => {
  const shell = harness();
  shell.attach();
  assert.equal(shell.doc.listenerCount("touchmove"), 1);
  assert.equal(
    shell.doc.listenerTypes().sort().join(","),
    "touchcancel,touchend,touchmove,touchstart"
  );

  const web = harness(WEB_UA);
  web.attach();
  assert.equal(web.doc.listenerCount("touchmove"), 0, "web UA must not install any listener");
});

test("accepts a right swipe starting at 19px and rejects one starting at 24px", () => {
  const accepted = harness();
  accepted.attach();
  swipe(
    accepted,
    [
      { x: 19, t: 0 },
      { x: 60, t: 40 },
      { x: 120, t: 80 }
    ],
    null,
    { x: 160, t: 120 }
  );
  assert.ok(accepted.moves.length >= 2, "claimed gesture follows the finger");
  assert.equal(accepted.bibleCancels, 1, "bible swipe cancelled exactly once at claim");

  const rejected = harness();
  rejected.attach();
  swipe(rejected, [
    { x: 24, t: 0 },
    { x: 160, t: 40 },
    { x: 300, t: 80 }
  ]);
  assert.deepEqual(rejected.moves, [], "outside the edge zone nothing is claimed");
  assert.deepEqual(rejected.settles, []);
  assert.equal(rejected.bibleCancels, 0);
});

test("claims horizontal intent and releases vertical scroll intent untouched", () => {
  const horizontal = harness();
  horizontal.attach();
  swipe(horizontal, [
    { x: 0, y: 100, t: 0 },
    { x: 16, y: 103, t: 30 },
    { x: 120, y: 106, t: 60 }
  ]);
  assert.ok(horizontal.moves.length > 0, "horizontal intent claims the drawer");
  assert.equal(horizontal.settles.at(-1), true);

  const vertical = harness();
  vertical.attach();
  const first = vertical.doc.dispatch("touchstart", touch({ x: 5, y: 200, timeStamp: 0 }));
  vertical.doc.dispatch("touchmove", touch({ x: 8, y: 240, timeStamp: 40 }));
  const move = vertical.doc.dispatch("touchmove", touch({ x: 10, y: 300, timeStamp: 80 }));
  assert.equal(first.type, "touchstart");
  assert.equal(move.prevented, 0, "vertical scroll must never be prevented");
  assert.deepEqual(vertical.moves, [], "vertical intent does not claim the drawer");
  vertical.doc.dispatch("touchend", touch({ x: 10, y: 300, timeStamp: 90 }));
  assert.deepEqual(vertical.settles, []);
  assert.equal(vertical.bibleCancels, 0);
});

test("follows the finger with clamped progress and settles by threshold", () => {
  const below = harness();
  below.attach();
  swipe(below, [
    { x: 5, t: 0 },
    { x: 30, t: 20 },
    { x: 140, t: 200 },
    { x: 140, t: 260 }
  ]);
  // width 300，progress = (140 - 5) / 300 ≈ 0.45 → 关
  assert.equal(below.moves.at(-1), 0.45);
  assert.deepEqual(below.settles, [false]);

  const above = harness();
  above.attach();
  swipe(above, [
    { x: 5, t: 0 },
    { x: 30, t: 20 },
    { x: 170, t: 200 },
    { x: 170, t: 260 }
  ]);
  // progress = 165 / 300 = 0.55 → 开
  assert.equal(above.moves.at(-1), 0.55);
  assert.deepEqual(above.settles, [true]);
  assert.equal(above.bibleCancels, 1);

  const clamped = harness();
  clamped.attach();
  swipe(clamped, [
    { x: 0, t: 0 },
    { x: 400, t: 30 },
    { x: 700, t: 60 },
    { x: 700, t: 90 }
  ]);
  assert.equal(clamped.moves.at(-1), 1, "progress clamps at 1");
  assert.deepEqual(clamped.settles, [true]);
});

test("fling to the right opens even below the progress threshold", () => {
  const h = harness();
  h.attach();
  swipe(
    h,
    [
      { x: 5, t: 0 },
      { x: 40, t: 40 },
      { x: 50, t: 100 }
    ],
    null,
    { x: 130, t: 140 }
  );
  // progress = 125/300 ≈ 0.42 < 0.5，但末段速度 (130-50)/40 = 2px/ms > 0.5 → 开
  assert.deepEqual(h.settles, [true]);
});

test("fling velocity comes from the last touchmove samples when touchend repeats the last point", () => {
  // 真机上 touchend 的坐标与最后一次 touchmove 相同：速度必须由 move 采样得出。
  const quick = harness();
  quick.attach();
  swipe(quick, [
    { x: 5, t: 0 },
    { x: 30, t: 16 },
    { x: 60, t: 32 },
    { x: 95, t: 48 }
  ]);
  // progress = 90/300 = 0.3 < 0.5，窗口内速度 (95-30)/(48-16) ≈ 2px/ms → 开
  assert.deepEqual(quick.settles, [true]);

  const slow = harness();
  slow.attach();
  swipe(slow, [
    { x: 5, t: 0 },
    { x: 30, t: 16 },
    { x: 90, t: 300 },
    { x: 95, t: 600 }
  ]);
  // progress = 90/300 = 0.3，末尾窗口内没有位移（速度 0）→ 按阈值关
  assert.deepEqual(slow.settles, [false]);
});

test("a fast leftward release closes even above the progress threshold", () => {
  const h = harness();
  h.attach();
  swipe(h, [
    { x: 5, t: 0 },
    { x: 30, t: 16 },
    { x: 230, t: 200 },
    { x: 190, t: 216 },
    { x: 160, t: 232 }
  ]);
  // progress = 155/300 ≈ 0.52 ≥ 0.5，但抬指前 (160-230)/32 ≈ -2.2px/ms 向左甩 → 关
  assert.deepEqual(h.settles, [false]);
});

test("multi-touch aborts an in-flight gesture without settling", () => {
  const h = harness();
  h.attach();
  h.doc.dispatch("touchstart", touch({ x: 0, timeStamp: 0 }));
  h.doc.dispatch("touchmove", touch({ x: 40, timeStamp: 20 }));
  assert.ok(h.moves.length > 0);
  h.doc.dispatch("touchstart", touch({ x: 40, timeStamp: 30, touches: 2 }));
  assert.equal(h.aborted, 1, "second finger aborts the drag");
  assert.deepEqual(h.settles, [], "abort must not decide open/close");
  const move = h.doc.dispatch("touchmove", touch({ x: 120, timeStamp: 60, touches: 2 }));
  assert.equal(move.prevented, 0, "aborted gesture stops preventing scroll");
});

test("disabled state and detach leave the page untouched", () => {
  const disabled = harness();
  disabled.attach();
  disabled.enabled.value = false;
  swipe(disabled, [
    { x: 0, t: 0 },
    { x: 200, t: 50 },
    { x: 200, t: 60 }
  ]);
  assert.deepEqual(disabled.moves, []);
  assert.deepEqual(disabled.settles, []);
  assert.equal(disabled.bibleCancels, 0);

  const detached = harness();
  detached.attach();
  detached.detach();
  assert.equal(detached.doc.listenerCount("touchstart"), 0);
  assert.equal(detached.doc.listenerCount("touchmove"), 0);
  swipe(detached, [
    { x: 0, t: 0 },
    { x: 200, t: 40 },
    { x: 200, t: 60 }
  ]);
  assert.deepEqual(detached.moves, []);
  detached.detach();
});

test("touchcancel aborts instead of settling", () => {
  const h = harness();
  h.attach();
  h.doc.dispatch("touchstart", touch({ x: 0, timeStamp: 0 }));
  h.doc.dispatch("touchmove", touch({ x: 60, timeStamp: 30 }));
  h.doc.dispatch("touchcancel", touch({ x: 60, timeStamp: 40 }));
  assert.equal(h.aborted, 1);
  assert.deepEqual(h.settles, []);
});

test("open drawer closes by holding the pane and swiping left", () => {
  const h = harness();
  h.open.value = true;
  h.containsTarget.value = true;
  h.attach();
  swipe(
    h,
    [
      { x: 280, t: 0 },
      { x: 260, t: 30 },
      { x: 160, t: 200 },
      { x: 160, t: 260 }
    ],
    h.pane
  );
  // progress = 1 + (160-280)/300 = 0.6 → 仍算开
  assert.deepEqual(h.settles, [true]);

  const closer = harness();
  closer.open.value = true;
  closer.containsTarget.value = true;
  closer.attach();
  swipe(
    closer,
    [
      { x: 280, t: 0 },
      { x: 260, t: 30 },
      { x: 80, t: 200 },
      { x: 80, t: 260 }
    ],
    closer.pane
  );
  // progress = 1 - 200/300 ≈ 0.33 → 关
  assert.deepEqual(closer.settles, [false]);
  assert.equal(closer.bibleCancels, 1, "推回手势同样认领并掐断圣经右滑");
});

test("touches outside the pane while the drawer is open never claim", () => {
  const h = harness();
  h.open.value = true;
  h.containsTarget.value = false;
  h.attach();
  swipe(h, [
    { x: 350, t: 0 },
    { x: 250, t: 40 },
    { x: 100, t: 80 }
  ]);
  assert.deepEqual(h.moves, []);
  assert.deepEqual(h.settles, []);
});
