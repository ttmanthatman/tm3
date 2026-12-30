import type { ScoreEditionPage, ScoreLink, ScoreNote, ScoreStep } from "@shared/scoreEdition";

export function defaultOrder(page: ScoreEditionPage): ScoreStep[] {
  return page.playOrder?.length ? page.playOrder : page.melody.map((_, i) => ({ measure: i + 1, lyricLine: 1 }));
}

export function parseOrder(page: ScoreEditionPage, input: string): ScoreStep[] {
  const original = defaultOrder(page);
  if (!input.trim()) return original;
  const order: ScoreStep[] = [];
  for (const segment of input.split(/[,，、]/)) {
    const match = segment.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
    const start = Number(match?.[1]),
      end = Number(match?.[2] ?? start);
    if (!match || start < 1 || start > end || end > page.melody.length || order.length + end - start >= 4000) {
      throw new Error("请填写本页有效的小节号，例如 1-4,1-2,5");
    }
    for (let measure = start; measure <= end; measure++) order.push({ measure, lyricLine: 1 });
  }
  // An unchanged route keeps partial measures, transpositions and stanza changes.
  return original.length === order.length && original.every((step, i) => step.measure === order[i].measure)
    ? original
    : order;
}

export function shiftRow(cursor: number, direction: number, length: number) {
  const next = direction < 0 && cursor % 2 ? cursor - 1 : cursor + direction * 2;
  return Math.max(0, Math.min(length - 4, next));
}

type Glyph = { n?: ScoreNote; num: string | number; weight: number; at: number; d: number; dot?: boolean; x: number };
const esc = (value: string | number) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const text = (x: number, y: number, t: string | number, size: number, c = "#fffdf8", w = 600, a = "middle") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${c}" font-weight="${w}" text-anchor="${a}">${esc(t)}</text>`;
const line = (x: number, y: number, a: number, b: number, w = 4, c = "#f7f8f6") =>
  '<path d="M' + x + " " + y + " L" + a + " " + b + '" stroke="' + c + '" stroke-width="' + w + '"/>';
const dot = (x: number, y: number, r = 6) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fffdf8"/>';
const arc = (x: number, z: number) =>
  `<path class="arc" d="M${x} 132 Q${(x + z) / 2} 91 ${z} 132" fill="none" stroke="#fffdf8" stroke-width="4"/>`;
const beamsOf = (v?: Glyph) =>
  v?.n?.tuplet
    ? Math.max(0, Math.round(Math.log2(4 / (v.d * 1.5))))
    : (v?.n?.beams ?? (v ? Math.max(0, Math.round(Math.log2(4 / (v.d / (v.dot ? 1.5 : 1))))) : 0));
// Render one independent row in the same 1920 × 440 coordinate space for paper and projection.
export function renderRow(
  cur: ScoreEditionPage,
  order: ScoreStep[],
  offset: number,
  columns: number,
  verse: number,
  paper = false
) {
  const pair = order.slice(offset, offset + columns),
    prior = order[offset - 1],
    following = order[offset + pair.length];
  const stanza = (q: ScoreStep) => (verse > 0 ? verse : q.lyricLine || 1);
  const visibleNote = (n: ScoreNote, q: ScoreStep) =>
    n.at >= (q.fromAt ?? 0) &&
    n.at < (q.untilAt ?? Infinity) &&
    (!n.onlyLines || verse < 0 || n.onlyLines.includes(stanza(q)));
  function connection(n: ScoreNote, q: ScoreStep, next?: ScoreStep) {
    const a = n.alternateLink;
    if (a && (a.lyricLine ? a.lyricLine === stanza(q) : a.toMeasure === next?.measure)) return a;
    return n.link?.lines && verse >= 0 && !n.link.lines.includes(stanza(q)) ? null : n.link;
  }

  const parts = pair.map((q) => {
    const base = cur.melody[q.measure - 1],
      m = { ...base, key: q.key || base.key },
      s: Glyph[] = [];
    let chords = q.harmony || m.harmony || [];
    const from = q.fromAt;
    if (from !== undefined) chords = chords.filter((v, j) => v.at >= from || !chords[j + 1] || chords[j + 1].at > from);
    m.harmony = chords.filter((v) => v.at < (q.untilAt ?? Infinity));
    for (const n of m.events) {
      if (!visibleNote(n, q)) continue;
      const d = Math.min(n.duration || 4, (q.untilAt ?? Infinity) - n.at),
        dot = n.dot || [0.75, 1.5, 3, 6].includes(d);
      s.push({
        x: 0,
        n,
        at: n.at,
        d: d >= 8 ? 4 : d,
        dot,
        num: n.symbol ?? n.degree ?? "?",
        weight: d === 6 ? 1.52 : d >= 4 ? 1.31 : d >= 2 ? 1.04 : 0.94
      });
      for (let t = 4; t + 4 <= d + 0.001; t += 4) s.push({ x: 0, num: "–", weight: 1.04, at: n.at + t, d: 4 });
    }
    if (!s.length) s.push({ x: 0, num: "?", weight: 1, at: 0, d: 4 });
    return { q, m, s, width: s.reduce((a, t) => a + t.weight, 0) + 0.7 };
  });
  let out = "",
    left = 145;
  const total = parts.reduce((a, m) => a + m.width, 0),
    u = 1715 / Math.max(9, total),
    sp = 1715 / total;
  const fs = Math.min(92, u * 0.94),
    ly = Math.min(72, u * 0.82),
    links: [number, ScoreLink, number][] = [],
    locs: { x: number; id: number; at: number; col: number }[] = [];
  for (const [col, { q, m, s, width }] of parts.entries()) {
    let x = left + 0.35 * sp;
    const right = left + width * sp;
    for (const v of s) {
      v.x = x + sp * (0.5 * Math.min(1, v.weight));
      x += sp * v.weight;
    }
    const pq = pair[col - 1] || prior,
      previous = pq && cur.melody[pq.measure - 1];
    if (
      previous &&
      ((m.meter || cur.meter) !== (previous.meter || cur.meter) ||
        (m.key || cur.key) !== (pq.key || previous.key || cur.key))
    )
      out += text(left + 12, 29, [m.key || cur.key, m.meter || cur.meter].join("  "), 27, "#8edbca", 550, "start");
    if (!paper && m.leftBarline === "forward")
      out += line(left, 156, left, 277, 5, "#9fb5bd") + dot(left + 17, 199) + dot(left + 17, 232);
    const chords = [...(m.harmony ?? [])].sort((a, b) => a.at - b.at);
    const chordX = (t: number) => {
      if (t <= s[0].at) return s[0].x;
      const j = s.findIndex((o) => o.at > t);
      const prev = j < 0 ? s[s.length - 1] : s[j - 1],
        next = j < 0 ? { x: right, at: q.untilAt ?? prev.at + (prev.d || 4) } : s[j];
      return prev.x + (next.x - prev.x) * Math.min(1, (t - prev.at) / Math.max(0.001, next.at - prev.at));
    };
    const maxSize = paper ? Math.min(48, fs * 0.74) : 48;
    const labels = chords.map((v) => ({
      w: 0,
      x: chordX(v.at),
      name: v.symbol,
      em: Array.from(v.symbol).reduce(
        (a, c) => a + (/[\/il1]/.test(c) ? 0.38 : /[A-Gm]/.test(c) ? 0.79 : /[ -~]/.test(c) ? 0.6 : 1),
        0
      )
    }));
    const scale = Math.min(
      maxSize,
      (right - left - 10) /
        Math.max(
          1,
          labels.reduce((a, v) => a + v.em + 0.32, 0)
        )
    );
    let bound = right - 5;
    for (const v of labels.slice().reverse()) {
      v.w = v.em * scale;
      v.x = Math.min(v.x - scale * 0.39, bound - v.w);
      bound = v.x - scale * 0.32;
    }
    bound = left + 5;
    for (const v of labels) {
      v.x = Math.max(bound, v.x);
      out += text(v.x, 80, v.name, scale, "#ffcf80", 600, "start").replace(
        "<text ",
        '<text class="harmony" lengthAdjust="spacingAndGlyphs" textLength="' + v.w + '" '
      );
      bound = v.x + v.w + scale * 0.32;
    }
    for (const [i, v] of s.entries()) {
      const x = v.x,
        n = v.n,
        a = n?.alter ?? 0;
      const accidental = n?.implicitAlter
        ? ""
        : a > 0
          ? "♯".repeat(Math.min(2, a))
          : a < 0
            ? "♭".repeat(Math.min(2, -a))
            : "";
      const top = 220 + fs * 0.17;
      if (accidental) out += text(x - fs * 0.48, top - fs * 0.36, accidental, fs * 0.37);
      out += text(x, top, v.num, fs, v.num === "?" ? "#ffbf6c" : "#fffdf7");
      if (v.dot) out += dot(x + fs * 0.4, top - fs * 0.38, fs * 0.068);
      if (!n) continue;
      if (n.key && n.key !== s[i - 1]?.n?.key) out += text(x, 30, n.key, 30, "#8edbca");
      for (const [k, g] of (n.graceBefore || []).entries()) {
        const gx = x - fs * (0.47 + k * 0.4);
        out += text(gx, 159, g.degree, fs * 0.37) + line(gx - 10, 164, gx + 10, 164, 2);
        if (g.octave) out += dot(gx, g.octave > 0 ? 123 : 171, 3);
      }
      locs.push({ x, id: q.measure, at: v.at, col });
      const beams = beamsOf(v),
        next = s[i + 1],
        beat = ["6/8", "9/8", "12/8"].includes(m.meter || cur.meter) ? 6 : 4;
      const together = next && Math.floor((v.at + 0.0001) / beat) === Math.floor((next.at + 0.0001) / beat);
      if (
        n.tuplet &&
        i > 0 &&
        s[i - 1].n?.tuplet &&
        next?.n?.tuplet &&
        s.slice(0, i).filter((w) => w.n?.tuplet).length % 3 === 1
      )
        out += text(x, 110, "3", 31, "#afc7d5");
      if (n.fermata) out += arc(x - 21, x + 21) + dot(x, 150, 4);
      for (let j = 0; j < Math.min(4, beams); j++)
        out += line(
          x - fs * 0.3,
          top + 12 + j * 11,
          together && beamsOf(next) > j ? next.x : x + fs * 0.3,
          top + 12 + j * 11,
          4
        );
      const octave = n.degree ? (n.octave || 0) + (q.octaveShift || 0) : 0;
      for (let j = 0; j < Math.min(3, Math.abs(octave)); j++)
        out += dot(x, octave > 0 ? top - 0.95 * fs - 13 * j : top + 21 + 11 * beams + 13 * j, fs * 0.067);
      const both = verse < 0 && (n.lyrics?.length ?? 0) > 1,
        levels = both ? n.lyrics!.length : 1;
      for (const lang of both ? Array.from({ length: levels }, (_, k) => k + 1) : [stanza(q)]) {
        const word = n.lyrics?.[lang - 1] ?? (n.lyrics?.length === 1 ? n.lyrics[0] : null) ?? "";

        if (!word) continue;
        const glyphs = Array.from(word).reduce(
          (a, c) => a + (/[，。！？；、]/.test(c) ? 0.36 : /[ -~]/.test(c) ? 0.58 : 1),
          0
        );
        const size = Math.min(both ? Math.min(52, 119 / levels) : ly, (sp * v.weight * 0.94) / Math.max(1, glyphs));
        out +=
          '<g class="word">' +
          text(
            x + (/[，。！？；、]$/.test(word) ? size * 0.4 : 0),
            both ? 311 + ((lang - 0.5) * 128) / levels : 371,
            word,
            size,
            both && lang === 2 ? "#b4e7df" : undefined,
            550
          ) +
          "</g>";
      }
      const z = connection(n, q, pair[col + 1] || following);
      if (z) links.push([x, z, col]);
    }

    out += line(right, 156, right, 277, 3, "#9fb5bd");
    if (["final", "heavyDouble", "double", "backward", "repeatBack"].includes(m.rightBarline ?? ""))
      out += line(right - 12, 156, right - 12, 277, 4, "#9fb5bd");
    if (!paper && ["backward", "repeatBack"].includes(m.rightBarline ?? ""))
      out += dot(right - 32, 199) + dot(right - 32, 232);
    left = right;
  }
  for (const [x, z, col] of links) {
    const t = locs.find((o) => o.x > x && o.id === z.toMeasure && Math.abs(o.at - z.toAt) < 0.001);
    if (t) out += arc(x, t.x);
    else if (col === pair.length - 1 && following?.measure === z.toMeasure && z.toAt >= (following.fromAt ?? 0))
      out += arc(x, 1870);
  }
  if (prior) {
    for (const n of cur.melody[prior.measure - 1].events) {
      if (!visibleNote(n, prior)) continue;
      const z = connection(n, prior, pair[0]);
      if (!z || prior.measure === z.toMeasure) continue;
      const t = locs.find((o) => o.col === 0 && o.id === z.toMeasure && Math.abs(o.at - z.toAt) < 0.001);
      if (t) out += arc(145, t.x);
    }
  }
  const label = pair
    .map((q) => q.measure)
    .join(pair.length === 2 && pair[1].measure !== pair[0].measure + 1 ? " / " : "–");
  out = text(71, 230, paper ? pair[0].measure : label, label.length > 5 ? 24 : 31, "#8edbca") + out;
  if (!paper) return out;
  return out
    .replace(/fill="(#fffdf8|#fffdf7)"|stroke="(#fffdf8|#f7f8f6)"/g, (m) => m.replace(/#.{6}/, "#142632"))
    .replace(/fill="#b4e7df"/g, 'fill="#225e63"')
    .replace(/fill="#ffcf80"/g, 'fill="#80510f"')
    .replace(/fill="#8edbca"/g, 'fill="#005c57"');
}
