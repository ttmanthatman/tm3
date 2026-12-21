import { createHash } from "node:crypto";
import { openAsBlob } from "node:fs";
import { BlobReader, TextWriter, ZipReader } from "@zip.js/zip.js";
import { parseDocument } from "htmlparser2";
import { z } from "zod";
import { AUDIOBOOK_PREPROCESSOR, AUDIOBOOK_DEFAULT_VOICE, AUDIOBOOK_FEMALE_VOICE, audiobookEmotionSchema, audiobookBlocks, audiobookDigest, audiobookNoteReference, audiobookPositionKey, type AudiobookPosition, type AudiobookVoice, type AudiobookEmotion } from "../../shared/audiobook.js";

export const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
export const MAX_PLAN_BYTES = 8 * 1024 * 1024;

export class AudiobookInputError extends Error {}

export const audiobookPlanSchema = z.strictObject({
  version: z.union([z.literal(1), z.literal(2)]),
  revision: audiobookDigest,
  preprocessor: z.literal(AUDIOBOOK_PREPROCESSOR),
  reviewed: z.literal(true),
  omit: z.array(z.strictObject({
    section: z.string().min(1).max(1000),
    block: z.number().int().min(0).max(100000),
    start: z.number().int().nonnegative(),
    text: z.string().min(1).max(50000)
  })).max(20000),
  performance: z.array(z.strictObject({
    section: z.string().min(1).max(1000), block: z.number().int().min(0).max(100000),
    start: z.number().int().nonnegative(), text: z.string().min(1).max(50000),
    role: z.enum(["male", "female"]), emotion: audiobookEmotionSchema
  })).max(20000).optional()
}).refine(plan => plan.version === 2 ? plan.performance !== undefined : !plan.performance?.length,
  "角色与情绪标注需要 v2 预处理文件");
export type AudiobookPlan = z.infer<typeof audiobookPlanSchema>;
export type SourceBlock = { section: string; block: number; text: string };
export type AudiobookSegment = {
  position: AudiobookPosition;
  start: number;
  end: number;
  blockHash: string;
  text: string;
  spans?: { start: number; end: number; textStart: number; textEnd: number }[];
  voice?: AudiobookVoice;
  role?: "male" | "female";
  emotion?: AudiobookEmotion;
};

type ChildNode = ReturnType<typeof parseDocument>["children"][number];
type Element = Extract<ChildNode, { attribs: object }>;

function elements(nodes: ChildNode[], name: string): Element[] {
  return nodes.flatMap(node => {
    if (!("children" in node)) return [];
    if ("attribs" in node && node.name.split(":").at(-1) === name) return [node];
    return elements(node.children, name);
  });
}

export async function readAudiobookSource(filename: string) {
  const blob = await openAsBlob(filename);
  if (blob.size > 60 * 1024 * 1024) throw new AudiobookInputError("EPUB 文件超过上限");
  const revision = digest(Buffer.from(await blob.arrayBuffer()));
  const zip = new ZipReader(new BlobReader(blob));
  try {
    const entries = await zip.getEntries();
    if (entries.length > 4000) throw new AudiobookInputError("EPUB 条目过多");
    const files = new Map(entries.filter(entry => !entry.directory).map(entry => [entry.filename, entry]));
    let total = 0;
    const read = async (name: string) => {
      const entry = files.get(name);
      if (!entry || entry.directory || entry.uncompressedSize > 4 * 1024 * 1024) throw new AudiobookInputError("无法读取 EPUB 章节");
      total += entry.uncompressedSize;
      if (total > 40 * 1024 * 1024) throw new AudiobookInputError("EPUB 解压文本超过上限");
      return entry.getData(new TextWriter(), { checkSignature: true });
    };
    const container = parseDocument(await read("META-INF/container.xml"), { xmlMode: true });
    const root = elements(container.children, "rootfile")[0]?.attribs["full-path"];
    if (!root) throw new AudiobookInputError("EPUB 缺少 OPF");
    const opf = parseDocument(await read(root), { xmlMode: true });
    const manifest = elements(opf.children, "manifest")[0];
    const spine = elements(opf.children, "spine")[0];
    if (!manifest || !spine) throw new AudiobookInputError("EPUB 缺少目录");
    const items = new Map(elements(manifest.children, "item").map(item => [item.attribs.id, item.attribs]));
    const blocks: SourceBlock[] = [];
    const sections = new Set<string>();
    const references: { section: string; href: string }[] = [];
    const chapterBodies = [];
    for (const ref of elements(spine.children, "itemref")) {
      const item = items.get(ref.attribs.idref);
      if (!item?.href || ref.attribs.linear === "no" || item.properties?.split(/\s+/u).includes("nav")) continue;
      const url = new URL(item.href, new URL(root, "https://epub.invalid/"));
      if (url.origin !== "https://epub.invalid") throw new AudiobookInputError("EPUB 章节必须在书内");
      const section = url.pathname.slice(1);
      if (sections.has(section)) continue;
      sections.add(section);
      const doc = parseDocument(await read(decodeURIComponent(section)), { recognizeSelfClosing: true });
      const body = elements(doc.children, "body")[0];
      if (!body) continue;
      chapterBodies.push({ section, body });
      for (const link of elements(body.children, "a")) {
        const href = link.attribs.href;
        if (href && audiobookNoteReference(name => link.attribs[name])) references.push({ section, href });
      }
    }
    // Number blocks identically in both renderers. References to an unmarked note
    // definition are excluded from the plan by their unchanged source block index.
    const noteTargets = new Map<string, Set<string>>();
    for (const { section, href } of references) {
      try {
        const target = new URL(href, `https://epub.invalid/${section}`);
        if (target.origin !== "https://epub.invalid" || !target.hash) continue;
        const name = target.pathname.slice(1);
        const id = decodeURIComponent(target.hash.slice(1));
        // A footnote's return link targets an anchor inside the narration.
        if (/[-_]backlink$/i.test(id)) continue;
        const ids = noteTargets.get(name) ?? new Set<string>();
        ids.add(id);
        noteTargets.set(name, ids);
      } catch {
        // Broken internal links are still excluded from narration by their markup.
      }
    }
    for (const { section, body } of chapterBodies) {
      const targets = noteTargets.get(section);
      audiobookBlocks<ChildNode>(body, {
        tag: node => "attribs" in node ? node.name : "",
        text: node => node.type === "text" ? node.data : "",
        attr: (node, name) => "attribs" in node ? node.attribs[name] : undefined,
        children: node => "children" in node ? node.children : []
      }).forEach(({ node, text }, block) => {
        // An inline id often sits inside a paragraph; use ancestor ids for block
        // containers and inspect the block's own descendants for inline anchors.
        function marked(candidate: ChildNode, descendants: boolean): boolean {
          if (!targets || !("attribs" in candidate)) return false;
          if (targets.has(candidate.attribs.id ?? "")) return true;
          return descendants && candidate.children.some(child => marked(child, true));
        }
        if (node !== body && marked(node, true)) return;
        if (node !== body) {
          for (let ancestor = node.parent; ancestor && ancestor !== body; ancestor = ancestor.parent) {
            if (marked(ancestor as ChildNode, false)) return;
          }
        }
        blocks.push({ section, block, text });
      });
    }
    return { revision, blocks };
  } finally {
    await zip.close();
  }
}

export function prepareAudiobook(source: { revision: string; blocks: SourceBlock[] }, plan: AudiobookPlan) {
  if (source.revision !== plan.revision) throw new AudiobookInputError("有声书的 EPUB 版本与当前图书不一致");
  const key = (section: string, block: number) => audiobookPositionKey({ section, block, part: 0 });
  const blocks = new Map(source.blocks.map(block => [key(block.section, block.block), block]));
  const exclusions = new Map<string, { start: number; end: number }[]>();
  const performances = new Map<string, NonNullable<AudiobookPlan["performance"]>>();
  for (const performance of plan.performance ?? []) {
    const id = key(performance.section, performance.block);
    if (blocks.get(id)?.text.slice(performance.start, performance.start + performance.text.length) !== performance.text) {
      throw new AudiobookInputError("角色与情绪标注不匹配原文");
    }
    const items = performances.get(id) ?? [];
    items.push(performance);
    performances.set(id, items);
  }
  for (const position of plan.omit) {
    const id = key(position.section, position.block);
    const block = blocks.get(id);
    const end = position.start + position.text.length;
    if (block?.text.slice(position.start, end) !== position.text) throw new AudiobookInputError("预处理标记与 EPUB 原文不一致");
    const ranges = exclusions.get(id) ?? [];
    ranges.push({ start: position.start, end });
    exclusions.set(id, ranges);
  }
  const segments: AudiobookSegment[] = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const [id, block] of blocks) {
    const ranges = exclusions.get(id) ?? [];
    ranges.sort((a, b) => a.start - b.start);
    const boundaries = [...segmenter.segment(block.text)].map(segment => segment.index);
    boundaries.push(block.text.length);
    const boundarySet = new Set(boundaries);
    const performancesForBlock = (performances.get(id) ?? []).sort((a, b) => a.start - b.start);
    let performanceEnd = 0;
    for (const item of performancesForBlock) {
      const end = item.start + item.text.length;
      if (item.start < performanceEnd || !boundarySet.has(item.start) || !boundarySet.has(end)) {
        throw new AudiobookInputError("角色与情绪标注重叠或切开字符");
      }
      performanceEnd = end;
    }
    const blockHash = digest(block.text);
    let text = "";
    const spans: NonNullable<AudiobookSegment["spans"]> = [];
    function keep(from: number, to: number) {
      if (to <= from) return;
      const textStart = text.length;
      text += block.text.slice(from, to);
      spans.push({ start: from, end: to, textStart, textEnd: text.length });
    }
    let cursor = 0;
    for (const range of ranges) {
      if (range.start < cursor || !boundarySet.has(range.start) || !boundarySet.has(range.end)) {
        throw new AudiobookInputError("预处理标记重叠或切开了字符");
      }
      keep(cursor, range.start);
      cursor = range.end;
    }
    keep(cursor, block.text.length);
    let part = 0, start = 0;
    const textBoundaries = new Set([...segmenter.segment(text)].map(segment => segment.index));
    textBoundaries.add(text.length);
    const sourceToText = (offset: number) => {
      for (const span of spans) {
        if (offset <= span.start) return span.textStart;
        if (offset < span.end) return span.textStart + offset - span.start;
      }
      return text.length;
    };
    const styles = performancesForBlock.map(item => {
      const voice: AudiobookVoice = item.role === "female" ? AUDIOBOOK_FEMALE_VOICE : AUDIOBOOK_DEFAULT_VOICE;
      return { role: item.role, start: sourceToText(item.start), end: sourceToText(item.start + item.text.length), voice, emotion: item.emotion };
    }).filter(item => item.end > item.start);
    while (start < text.length) {
      let end = text.length;
      const style = styles.find(item => item.start <= start && item.end > start);
      const nextStyle = styles.find(item => item.start > start);
      end = style?.end ?? nextStyle?.start ?? end;
      if (end - start > 900) {
        const window = text.slice(start, start + 900);
        const breaks = [...window.matchAll(/[。！？!?；;\n]/gu)].map(match => match.index + 1);
        const breakAt = breaks.at(-1) ?? 0;
        end = breakAt > 400 ? start + breakAt : start + 900;
        while (end > start && !textBoundaries.has(end)) end--;
        if (end <= start) throw new AudiobookInputError("原文含有无法安全切分的字符");
      }
      const raw = text.slice(start, end), spoken = raw.trim();
      if (spoken) {
        const from = start + raw.indexOf(spoken), to = from + spoken.length;
        const mapping = spans.filter(span => span.textStart < to && span.textEnd > from).map(span => {
          const left = Math.max(from, span.textStart), right = Math.min(to, span.textEnd);
          return { start: span.start + left - span.textStart, end: span.start + right - span.textStart,
            textStart: left - from, textEnd: right - from };
        });
        segments.push({ position: { section: block.section, block: block.block, part: part++ },
          start: mapping[0]!.start, end: mapping.at(-1)!.end, blockHash, text: spoken,
          ...(style ? { voice: style.voice, role: style.role, emotion: style.emotion } : {}),
          ...(mapping.length > 1 ? { spans: mapping } : {}) });
      }
      start = end;
    }
  }
  return segments;
}
