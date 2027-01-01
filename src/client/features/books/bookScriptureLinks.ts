import { extractBibleReferenceMatches } from "../../bibleReferences";
import { bookTextModel } from "./bookTextModel";

const block = "p, div, li, blockquote, dd, dt, h1, h2, h3, h4, h5, h6, td, th, pre, section, article, aside, figcaption";
const interactive = "a, button, [role=link], [contenteditable], ruby";
const decoration = "data-book-scripture-links";
const highlightName = "book-scripture-links";

export function bookScriptureMatches(text: string) {
  const normalized = text
    .replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10))
    .replace(/[：﹕]/g, ":")
    .replace(/節/g, "节");
  return extractBibleReferenceMatches(normalized, Infinity, { includeRepeated: true });
}

export function attachBookScriptureLinks(doc: Document, open: (reference: string) => void) {
  const view = doc.defaultView as (Window & {
    CSS?: { highlights?: HighlightRegistry };
    Highlight?: typeof Highlight;
  }) | null;
  if (!view || !doc.body) return;
  const model = bookTextModel(doc);
  const entries = bookScriptureMatches(model.text.text).flatMap(({ reference, start, end }) => {
    const range = model.range(start, end);
    const from = range?.startContainer.parentElement;
    const to = range?.endContainer.parentElement;
    if (!range || !from || !to || from.closest(block) !== to.closest(block)
      || from.closest(interactive) || to.closest(interactive) || range.cloneContents().querySelector(interactive)) return [];
    const button = doc.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `在圣经中阅读 ${reference}`);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      open(reference);
    });
    return [{ reference, range, button, rects: [] as DOMRect[] }];
  });
  if (!entries.length) return;

  const registry = view.CSS?.highlights;
  const highlight = registry && view.Highlight ? new view.Highlight() : null;
  if (highlight) {
    // Give quote highlights precedence when they overlap a scripture reference.
    highlight.priority = -1;
    for (const { range } of entries) highlight.add(range);
    registry?.set(highlightName, highlight);
  }

  // Keep the controls outside the EPUB body so saved CFIs and selectable source text stay intact.
  const stylesheet = doc.createElement("style");
  stylesheet.textContent = `
    ::highlight(${highlightName}) { color: var(--book-scripture-link-color, #0066cc); }
    [${decoration}] { all: initial !important; position: absolute !important; top: 0 !important; left: 0 !important; width: 0 !important; height: 0 !important; pointer-events: none !important; z-index: 8 !important; }
    [${decoration}] > * { all: initial !important; position: absolute !important; display: block !important; pointer-events: none !important; }
    [${decoration}] > button:focus-visible { outline: 2px solid var(--book-scripture-link-color, #0066cc) !important; outline-offset: 1px !important; }
    ${highlight ? "" : `[${decoration}] > * { background: rgba(78, 158, 255, .2) !important; }`}
  `;
  doc.head.append(stylesheet);
  const overlay = doc.createElement("div");
  overlay.setAttribute(decoration, "");
  doc.documentElement.append(overlay);
  for (const { button } of entries) overlay.append(button);

  let frame = 0;
  let destroyed = false;
  function refresh() {
    if (destroyed || frame || !view) return;
    frame = view.requestAnimationFrame(() => {
      frame = 0;
      for (const mark of overlay.querySelectorAll("span")) mark.remove();
      const origin = overlay.getBoundingClientRect();
      for (const entry of entries) {
        entry.rects = Array.from(entry.range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
        entry.button.style.setProperty("display", entry.rects.length ? "block" : "none", "important");
        entry.rects.forEach((rect, index) => {
          if (index && highlight) return;
          const control = index ? doc.createElement("span") : entry.button;
          if (index) overlay.append(control);
          for (const [key, value] of Object.entries({ left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height })) {
            control.style.setProperty(key, `${value}px`, "important");
          }
        });
      }
    });
  }
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refresh);
  observer?.observe(doc.body);
  observer?.observe(doc.documentElement);
  view.addEventListener("resize", refresh);
  view.addEventListener("scroll", refresh);
  doc.addEventListener("load", refresh, true);
  void doc.fonts?.ready.then(refresh);
  refresh();
  return {
    refresh,
    activate(event: MouseEvent) {
      // Let pointers reach the source text so dragging and long-press selection still work.
      const entry = entries.find(({ rects }) => rects.some(rect => event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom));
      if (!entry) return false;
      open(entry.reference);
      return true;
    },
    destroy() {
      destroyed = true;
      if (frame) view.cancelAnimationFrame(frame);
      observer?.disconnect();
      view.removeEventListener("resize", refresh);
      view.removeEventListener("scroll", refresh);
      doc.removeEventListener("load", refresh, true);
      if (highlight && registry?.get(highlightName) === highlight) registry.delete(highlightName);
      overlay.remove();
      stylesheet.remove();
    }
  };
}
