import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AUDIOBOOK_PREPROCESSOR } from "../../shared/audiobook.js";
import { createAudiobookLibrary, indexAudiobook } from "./library.js";
import { digest } from "./source.js";

test("lookahead includes a short successor and its following long paragraphs without synthesizing them", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "audiobook-lookahead-"));
  const previous = process.env.AUDIOBOOK_SYNTHESIS_ENABLED;
  process.env.AUDIOBOOK_SYNTHESIS_ENABLED = "1";
  t.after(async () => {
    if (previous === undefined) delete process.env.AUDIOBOOK_SYNTHESIS_ENABLED;
    else process.env.AUDIOBOOK_SYNTHESIS_ENABLED = previous;
    await fs.rm(directory, { recursive: true, force: true });
  });
  const texts = ["正在播放的一段。", "阿们", "文".repeat(100), "字".repeat(80), "不在窗口内。"];
  const segments = texts.map((text, block) => ({ text, position: { section: "chapter.xhtml", block, part: 0 },
    start: 0, end: text.length, blockHash: digest(text) }));
  const revision = "a".repeat(64);
  const book = indexAudiobook(revision, { version: 1, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true, omit: [] }, segments);
  const calls: string[] = [];
  const library = createAudiobookLibrary(directory, path.join(directory, "cache"), async segment => {
    calls.push(segment.text);
    return { audio: Buffer.from("ID3 test audio"), words: [] };
  });
  const clip = await library.getClip(book, segments[0]!.position);
  assert.deepEqual(clip?.lookahead?.map(entry => [entry.position.block, entry.characters]), [[1, 2], [2, 100], [3, 80]]);
  assert.deepEqual(calls, [texts[0]]);
});
