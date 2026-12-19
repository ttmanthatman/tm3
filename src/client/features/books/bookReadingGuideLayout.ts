import type { BookReadingGuide } from "@shared/bookReadingGuide";
import type { NoteAnchor } from "./bookNoteSplit";

export type GuideAnchor = NoteAnchor & { text: string };
type Section = { href: string };
type BlockGroup = { id: string; text: string; blocks: Element[] };

export function createBookReadingGuideLayout(guide: BookReadingGuide) {
  const groupsByDocument = new WeakMap<Document, BlockGroup[]>();
  function groups(doc: Document, href: string) {
    const cached = groupsByDocument.get(doc);
    if (cached) return cached;
    const body = doc.body;
    // Keep the indices of existing guides when supporting quotes without paragraph markup.
    const blocks = body ? [
      ...body.querySelectorAll("p, li"),
      ...[...body.querySelectorAll("blockquote")].filter(quote =>
        !quote.closest("p, li") && !quote.querySelector("p, li, blockquote"))
    ] : [];
    const matches = (guide.sections[href] ?? []).flatMap((summary, index) => {
      const elements = summary.blocks.map(block => blocks[block]);
      if (!elements.every((element): element is Element => !!element)) return [];
      return [{ id: `${href}:${index}`, text: summary.text, blocks: elements }];
    });
    groupsByDocument.set(doc, matches);
    return matches;
  }

  return (sections: ReadonlyMap<Document, Section>, bounds: DOMRect, topInset: number, bottomInset: number) => {
    const anchors: GuideAnchor[] = [];
    const top = bounds.top + topInset, bottom = bounds.bottom - bottomInset;
    for (const [doc, { href }] of sections) {
      const frame = doc.defaultView?.frameElement;
      if (!frame?.isConnected) continue;
      const box = frame.getBoundingClientRect();
      if (!box.width || !box.height || box.bottom <= top || box.top >= bottom || box.right <= bounds.left || box.left >= bounds.right) continue;
      const sx = box.width / (frame.clientWidth || box.width), sy = box.height / (frame.clientHeight || box.height);
      for (const { id, text, blocks } of groups(doc, href)) {
        let start = Infinity, end = -Infinity, right = 0;
        for (const block of blocks) {
          for (const rect of block.getClientRects()) {
            if (!rect.width || !rect.height) continue;
            const x = Math.max(bounds.left, box.left + rect.left * sx - 4);
            const y = Math.max(top, box.top + rect.top * sy - 2);
            const width = Math.min(bounds.right - 1, box.left + rect.right * sx + 4) - x;
            const height = Math.min(bottom, box.top + rect.bottom * sy + 2) - y;
            if (width <= 1 || height <= 1) continue;
            start = Math.min(start, y - bounds.top);
            end = Math.max(end, y + height - bounds.top);
            right = Math.max(right, x + width - bounds.left);
          }
        }
        if (end > start) anchors.push({ id, text, top: start, bottom: end, x: right, y: (start + end) / 2 });
      }
    }
    return anchors.sort((a, b) => a.y - b.y || a.x - b.x);
  };
}
