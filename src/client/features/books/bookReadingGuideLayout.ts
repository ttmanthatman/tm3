import type { BookReadingGuide } from "@shared/bookReadingGuide";
import type { NoteAnchor } from "./bookNoteSplit";

type GuideRect = { x: number; y: number; width: number; height: number };
export type GuideAnchor = NoteAnchor & { outlines: GuideRect[]; text: string };
type Section = { href: string };
type BlockGroup = { id: string; text: string; blocks: Element[] };


function extendOutline(outlines: GuideRect[], rect: GuideRect) {
  const previous = outlines.at(-1);
  const sharedWidth = previous ? Math.min(previous.x + previous.width, rect.x + rect.width) - Math.max(previous.x, rect.x) : 0;
  if (!previous || sharedWidth <= Math.min(previous.width, rect.width) / 2) {
    outlines.push(rect);
    return;
  }
  const x = Math.min(previous.x, rect.x), y = Math.min(previous.y, rect.y);
  previous.width = Math.max(previous.x + previous.width, rect.x + rect.width) - x;
  previous.height = Math.max(previous.y + previous.height, rect.y + rect.height) - y;
  previous.x = x;
  previous.y = y;
}

export function createBookReadingGuideLayout(guide: BookReadingGuide) {
  const groupsByDocument = new WeakMap<Document, BlockGroup[]>();
  function groups(doc: Document, href: string) {
    const cached = groupsByDocument.get(doc);
    if (cached) return cached;
    const blocks = doc.body?.querySelectorAll("p, li");
    const matches = (guide.sections[href] ?? []).flatMap((summary, index) => {
      const elements = summary.blocks.map(block => blocks?.[block]);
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
        const outlines: GuideRect[] = [];
        for (const block of blocks) {
          for (const rect of block.getClientRects()) {
            if (!rect.width || !rect.height) continue;
            const x = Math.max(bounds.left, box.left + rect.left * sx - 4);
            const y = Math.max(top, box.top + rect.top * sy - 2);
            const width = Math.min(bounds.right - 1, box.left + rect.right * sx + 4) - x;
            const height = Math.min(bottom, box.top + rect.bottom * sy + 2) - y;
            if (width > 1 && height > 1) extendOutline(outlines, { x: x - bounds.left, y: y - bounds.top, width, height });
          }
        }
        const last = outlines.at(-1);
        if (last) anchors.push({ id, text, outlines, x: last.x + last.width, y: last.y + last.height / 2 });
      }
    }
    return anchors.sort((a, b) => a.y - b.y || a.x - b.x);
  };
}
