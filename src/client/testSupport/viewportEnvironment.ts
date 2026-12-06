/** Minimal browser geometry for viewport consumers; no layout engine required. */
export function installViewportEnvironment(height = 844, visualHeight = 797, standalone = true) {
  const names = ["window", "document", "navigator", "HTMLElement", "localStorage", "ResizeObserver"] as const;
  const originals = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  class TestElement {
    isContentEditable = false;
    constructor(public editing = false) {}
    matches() { return this.editing; }
  }
  const viewport = Object.assign(new EventTarget(), { height: visualHeight, offsetTop: 0 });
  const document = Object.assign(new EventTarget(), {
    activeElement: null as TestElement | null,
    documentElement: { clientHeight: height }
  });
  const window = Object.assign(new EventTarget(), {
    innerHeight: height, visualViewport: viewport, matchMedia: () => ({ matches: standalone })
  });
  const storage = new Map<string, string>();
  const observers: { disconnected: boolean }[] = [];
  class TestResizeObserver {
    disconnected = false;
    constructor() { observers.push(this); }
    observe() { this.disconnected = false; }
    disconnect() { this.disconnected = true; }
  }
  const replacements = {
    window, document, navigator: { standalone }, HTMLElement: TestElement,
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    ResizeObserver: TestResizeObserver
  };
  for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, value: replacements[name] });
  return {
    window, document, viewport, storage, observers,
    focus(editing: boolean) {
      document.activeElement = editing ? new TestElement(true) : null;
      document.dispatchEvent(new Event(editing ? "focusin" : "focusout"));
    },
    restore() {
      for (const [name, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    }
  };
}
