import type { BookNoteArea } from "./bookNoteHighlights";

export type NoteAnchor = { id: string; x: number; y: number; top: number; bottom: number };

// The iframe may be larger than the viewport (Foliate columns), or scaled
// for a fixed layout. Use the last *visible* fragment of a multiline quote.
export function visibleNoteAnchors(
  sections: ReadonlyMap<Document, { areas: BookNoteArea[] }>, bounds: DOMRect, topInset = 0, bottomInset = 0
): NoteAnchor[] {
  const anchors: NoteAnchor[] = [];
  for (const [doc, { areas }] of sections) {
    const frame = doc.defaultView?.frameElement;
    if (!areas.length || !frame?.isConnected) continue;
    const box = frame.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom <= bounds.top || box.top >= bounds.bottom
      || box.right <= bounds.left || box.left >= bounds.right) continue;
    const sx = box.width / (frame.clientWidth || box.width), sy = box.height / (frame.clientHeight || box.height);
    for (const { note, rects, paragraph } of areas) {
      let top = Infinity, bottom = -Infinity, x = 0;
      for (const rect of rects) {
        const start = Math.max(topInset, box.top + rect.top * sy - bounds.top);
        const end = Math.min(bounds.height - bottomInset, box.top + rect.bottom * sy - bounds.top);
        if (start >= end || box.left + rect.right * sx <= bounds.left || box.left + rect.left * sx >= bounds.right) continue;
        top = Math.min(top, start);
        bottom = Math.max(bottom, end);
        x = Math.min(bounds.right, box.left + rect.right * sx) - bounds.left;
      }
      if (bottom <= top) continue;
      const y = bottom;
      if (paragraph) {
        for (const rect of paragraph.getClientRects()) {
          if (box.left + rect.right * sx <= bounds.left || box.left + rect.left * sx >= bounds.right) continue;
          top = Math.min(top, Math.max(topInset, box.top + rect.top * sy - bounds.top));
          bottom = Math.max(bottom, Math.min(bounds.height - bottomInset, box.top + rect.bottom * sy - bounds.top));
        }
      }
      anchors.push({ id: note.id, x, y, top, bottom });
    }
  }
  anchors.sort((a, b) => a.y - b.y || a.x - b.x);
  // Divide a shared paragraph edge into non-overlapping targets for its notes.
  for (let i = 0; i < anchors.length;) {
    const { top, bottom } = anchors[i]!;
    let end = i + 1;
    while (anchors[end]?.top === top && anchors[end]?.bottom === bottom) end++;
    const height = (bottom - top) / (end - i);
    for (let j = i; j < end; j++) {
      anchors[j]!.top = top + (j - i) * height;
      anchors[j]!.bottom = top + (j - i + 1) * height;
    }
    i = end;
  }
  return anchors;
}

// Keep cards in reading order. Pack forward, then use free space above
// crowded passages before letting the rail scroll independently.
export function placeNoteCards(items: { y: number; height: number }[], available: number) {
  const gap = 10;
  let edge = gap;
  const tops = items.map(({ y, height }) => {
    const top = Math.max(edge, y - 20);
    edge = top + height + gap;
    return top;
  });
  edge = Math.max(available, items.reduce((sum, item) => sum + item.height + gap, gap));
  for (let i = items.length - 1; i >= 0; i--) {
    edge = tops[i] = Math.min(tops[i]!, edge - items[i]!.height - gap);
  }
  return tops;
}

// Prefer the paragraph crossing the reading line, then its nearest neighbour.
export function nearestPassage(anchors: NoteAnchor[], line: number) {
  let best = "", distance = Infinity;
  for (const anchor of anchors) {
    const gap = Math.max(0, anchor.top - line, line - anchor.bottom);
    if (gap < distance) { best = anchor.id; distance = gap; }
  }
  return best;
}
