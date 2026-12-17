import type { BookNoteArea } from "./bookNoteHighlights";

export type NoteAnchor = { id: string; x: number; y: number };

// The iframe may be larger than the viewport (Foliate columns), or scaled
// for a fixed layout. Use the last *visible* fragment of a multiline quote.
export function visibleNoteAnchors(
  sections: ReadonlyMap<Document, { areas: BookNoteArea[] }>, bounds: DOMRect
): NoteAnchor[] {
  const anchors: NoteAnchor[] = [];
  for (const [doc, { areas }] of sections) {
    const frame = doc.defaultView?.frameElement;
    if (!areas.length || !frame?.isConnected) continue;
    const box = frame.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom <= bounds.top || box.top >= bounds.bottom
      || box.right <= bounds.left || box.left >= bounds.right) continue;
    const sx = box.width / (frame.clientWidth || box.width), sy = box.height / (frame.clientHeight || box.height);
    for (const { note, rects } of areas) {
      for (let i = rects.length - 1; i >= 0; i--) {
        const rect = rects[i]!;
        const x = box.left + rect.right * sx, y = box.top + rect.bottom * sy;
        if (x <= bounds.left || box.left + rect.left * sx >= bounds.right
          || y <= bounds.top || box.top + rect.top * sy >= bounds.bottom) continue;
        anchors.push({ id: note.id, x: Math.min(bounds.right, x) - bounds.left, y: Math.min(bounds.height, y - bounds.top) });
        break;
      }
    }
  }
  return anchors.sort((a, b) => a.y - b.y || a.x - b.x);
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
