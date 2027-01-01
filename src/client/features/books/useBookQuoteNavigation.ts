import { onScopeDispose, ref } from "vue";
import { sectionAtFraction } from "../../books/reader";
import { findBookQuoteRange } from "./bookNoteHighlights";
import { commentaryFraction, commentaryRange } from "./wiersbeCommentary";
import { highlightBookQuote } from "./bookQuoteHighlight";
import { resolveBookLocator, type BookPublication, type BookLocatorStatus } from "./bookLocator";
import type { BookLocation } from "./bookReading";

export function useBookQuoteNavigation(options: {
  sectionFractions: () => number[];
  publication?: () => BookPublication | null;
  sectionHref?: (index: number) => string;
  sectionIndex?: (href: string) => number;
  cfiRange?: (cfi: string, doc: Document) => Range | null;
  navigateFraction: (fraction: number) => Promise<void>;
  navigateRange: (doc: Document, index: number, range: Range, topInset?: number) => Promise<void>;
}) {
  const error = ref("");
  const currentLocation = ref<BookLocation | null>(null);
  const status = ref<BookLocatorStatus | null>(null);
  const documents = new Map<number, Document>();
  let removeHighlight: (() => void) | undefined;
  let highlightTimer: ReturnType<typeof setTimeout> | undefined;
  let sequence = 0;
  function clearHighlight() {
    clearTimeout(highlightTimer);
    removeHighlight?.();
    removeHighlight = undefined;
  }
  function clear() {
    sequence++;
    error.value = "";
    status.value = null;
    currentLocation.value = null;
    clearHighlight();
  }
  const bind = (doc: Document, index: number) => {
    for (const [key, previous] of documents) if (!previous.defaultView?.frameElement?.isConnected) documents.delete(key);
    documents.set(index, doc);
  };
  const unbind = (doc: Document) => { for (const [index, bound] of documents) if (bound === doc) documents.delete(index); };
  async function applyHighlight(location: BookLocation, request: number): Promise<boolean> {
    if (!location.quote && !location.locator && !location.commentary) { status.value = "approximate"; return false; }
    const target = sectionAtFraction(options.sectionFractions(), location.fraction);
    const index = location.commentary ? location.commentary.section - 1
      : location.locator && options.sectionIndex ? options.sectionIndex(location.locator.sectionHref) : target.index;
    const doc = documents.get(index);
    if (!doc?.defaultView?.frameElement?.isConnected) { status.value = "not-found"; return false; }
    let range: Range | null = null;
    if (location.commentary) {
      const publication = options.publication?.();
      if (publication?.bookId !== location.bookId || publication.publicationRevision !== location.commentary.revision
        || options.sectionHref?.(index) !== `OEBPS/f${location.commentary.section}.xhtml`) {
        status.value = "revision-mismatch";
        return false;
      }
      range = commentaryRange(doc, location.commentary);
      status.value = range ? "exact" : "not-found";
    } else if (location.locator && options.publication && options.sectionHref) {
      const publication = options.publication();
      if (!publication) { status.value = "revision-mismatch"; return false; }
      const cfiRange = location.locator.cfi ? options.cfiRange?.(location.locator.cfi, doc) : null;
      const resolved = resolveBookLocator(publication, options.sectionHref(index), doc, location.locator, cfiRange);
      status.value = resolved.status; range = resolved.range ?? null;
    } else {
      range = findBookQuoteRange(doc, location.quote ?? "", target.fraction);
      // Legacy percentage/quote data has no verifiable identity, even when text matches.
      status.value = range ? "approximate" : "not-found";
    }
    if (!range || !Array.from(range.getClientRects()).some(rect => rect.width > 0 && rect.height > 0)) {
      if (range) status.value = "not-found";
      return false;
    }
    await options.navigateRange(doc, index, range, location.commentary ? 72 : undefined);
    if (request !== sequence) return false;
    removeHighlight = highlightBookQuote(doc, range);
    if (location.commentary) highlightTimer = setTimeout(clearHighlight, 3500);
    if (location.locator) currentLocation.value = location;
    return true;
  }
  async function highlight(location: BookLocation) {
    clear();
    await applyHighlight(location, sequence);
  }
  async function jump(location: BookLocation) {
    clear();
    const request = sequence;
    let fraction = location.fraction;
    if (location.locator && options.sectionIndex) {
      const index = options.sectionIndex(location.locator.sectionHref);
      const starts = options.sectionFractions();
      if (index >= 0 && index !== sectionAtFraction(starts, fraction).index) {
        fraction = (starts[index]! + starts[index + 1]!) / 2;
      }
    }
    try {
      if (location.commentary) fraction = commentaryFraction(options.sectionFractions(), location.commentary);
      await options.navigateFraction(fraction);
      if (request !== sequence) return;
      const highlighted = await applyHighlight(location, request);
      if (!highlighted && location.locator && request === sequence && fraction !== location.fraction) {
        // The locator chapter was loaded only to verify the text address.
        await options.navigateFraction(location.fraction);
      }
    } catch (cause) {
      if (request !== sequence) return;
      status.value = "not-found";
      error.value = cause instanceof Error ? cause.message : "原文位置加载失败，请重试";
    }
  }
  function reset() { clear(); documents.clear(); }
  onScopeDispose(reset);
  return { error, status, currentLocation, releaseLocation: () => { currentLocation.value = null; }, bind, unbind, highlight, jump, clear, reset };
}
