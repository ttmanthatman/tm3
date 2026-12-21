import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { TextReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js";
import { AUDIOBOOK_PREPROCESSOR, AUDIOBOOK_FEMALE_VOICE } from "../../shared/audiobook.js";
import { audiobookIdentity } from "./library.js";
import { digest, prepareAudiobook, readAudiobookSource, type AudiobookPlan } from "./source.js";

test("prefixed EPUB paragraphs and footnote return links preserve reviewed source positions", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "audiobook-backlinks-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, "book.epub");
  const epub = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await epub.add("META-INF/container.xml", new TextReader(
    '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>'
  ));
  await epub.add("book.opf", new TextReader(
    '<package><manifest><item id="c" href="chapter.xhtml"/></manifest><spine><itemref idref="c"/></spine></package>'
  ));
  await epub.add("chapter.xhtml", new TextReader(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:html="http://www.w3.org/1999/xhtml"><body>
    <html:p>正文<span id="footnote-3-backlink"><a href="#footnote-3" role="doc-noteref">3</a></span>继续。</html:p>
    <html:p id="footnote-3"><a href="#footnote-3-backlink">3</a>未标记的脚注文字。</html:p>
    <html:aside role="doc-footnote"><html:p>有标记的脚注文字。</html:p></html:aside>
    <html:p>下一段正文。</html:p>
    </body></html>`));
  await writeFile(filename, await epub.close());

  const source = await readAudiobookSource(filename);
  assert.deepEqual(source.blocks, [
    { section: "chapter.xhtml", block: 0, text: "正文继续。" },
    { section: "chapter.xhtml", block: 1, text: "未标记的脚注文字。", inferredNote: true },
    { section: "chapter.xhtml", block: 2, text: "下一段正文。" }
  ]);
  const plan: AudiobookPlan = {
    version: 1, revision: source.revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true,
    omit: [{ section: "chapter.xhtml", block: 1, start: 0, text: "未标记的脚注文字。" }]
  };
  assert.deepEqual(
    prepareAudiobook(source, plan).map(segment => [segment.position.block, segment.text]),
    [[0, "正文继续。"], [2, "下一段正文。"]]
  );
  assert.deepEqual(prepareAudiobook(source, { ...plan, omit: [] }), prepareAudiobook(source, plan));
});

test("inline notes are omitted without cutting narration and retain exact source spans", () => {
  const text = "你好[12]，世界。";
  const revision = digest("epub");
  const source = { revision, blocks: [{ section: "c.xhtml", block: 4, text }] };
  const plan: AudiobookPlan = { version: 1, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true,
    omit: [{ section: "c.xhtml", block: 4, start: 2, text: "[12]" }] };
  const result = prepareAudiobook(source, plan);
  assert.equal(result.length, 1);
  assert.equal(result[0]!.text, "你好，世界。");
  assert.deepEqual(result[0]!.spans, [
    { start: 0, end: 2, textStart: 0, textEnd: 2 },
    { start: 6, end: 10, textStart: 2, textEnd: 6 }
  ]);
  assert.throws(() => prepareAudiobook(source, { ...plan, omit: [...plan.omit, ...plan.omit] }), /重叠/);
});

test("verse labels are excluded while character dialogue keeps its source, voice and emotion", () => {
  const text = "8 她说：给我孩子，不然我就死了。她十八岁。";
  const revision = digest("version2");
  const source = { revision, blocks: [{ section: "c.xhtml", block: 1, text }] };
  const quote = "给我孩子，不然我就死了。";
  const plan: AudiobookPlan = { version: 2, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true,
    omit: [{ section: "c.xhtml", block: 1, start: 0, text: "8 " }],
    performance: [{ section: "c.xhtml", block: 1, start: text.indexOf(quote), text: quote, role: "female", emotion: "desperate" }] };
  const result = prepareAudiobook(source, plan);
  assert.deepEqual(result.map(segment => segment.text), ["她说：", quote, "她十八岁。"]);
  assert.equal(result[1]!.voice, AUDIOBOOK_FEMALE_VOICE);
  assert.equal(result[1]!.emotion, "desperate");
  assert.equal(result[1]!.start, text.indexOf(quote));
  assert.equal(result[0]!.voice, undefined);
  const identity = audiobookIdentity(revision, result[1]!);
  assert.notEqual(identity.key, audiobookIdentity(revision, { ...result[1]!, emotion: "sad" }).key);
  assert.notEqual(identity.key, audiobookIdentity(revision, { ...result[1]!, emotion: "neutral" }).key);
  assert.throws(() => prepareAudiobook(source, { ...plan, performance: [...plan.performance!, ...plan.performance!] }), /重叠/);
});
