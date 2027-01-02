import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { guideLink, parseGuideLink } from "./links.js";
import test from "node:test";
import { chapters, findSteps, groups, stepAtTime } from "./guide.js";

test("each guide chapter has ordered local cue points and illustrations", () => {
  assert.deepEqual(groups.flatMap(g => chapters.slice(g.start - 1, g.end)), chapters);
  assert.equal(chapters.length, 25);
  for (const [i, chapter] of chapters.entries()) {
    assert.equal(chapter.id, String(i + 1).padStart(2, "0"));
    assert.equal(chapter.steps[0].at, 0);
    assert.ok(chapter.steps.some(step => step.pictures?.length));
    for (const [index, step] of chapter.steps.entries()) {
      assert.equal(stepAtTime(chapter, step.at), index);
      if (index) assert.equal(stepAtTime(chapter, step.at - 0.01), index - 1);
      for (const picture of step.pictures ?? []) {
        assert.ok(picture.caption && existsSync(new URL("./figures/" + picture.id + ".webp", import.meta.url)), picture.id);
      }
    }
  }
});

test("search ranks specific actions before chapter matches and supports common input variants", () => {
  assert.equal(findSteps(" 光晕 ")[0].chapter.id, "06");
  assert.equal(findSteps("语音识别")[0].chapter.id, "03");
  assert.equal(findSteps("ＡＩ 查经")[0].chapter.id, "11");
  assert.equal(findSteps("笔记 导出")[0].chapter.id, "12");
  assert.equal(findSteps("曲谱")[0].chapter.id, "18");
  assert.equal(findSteps("田字形")[0].chapter.id, "25");
  assert.equal(findSteps("指定 接收窗格")[0].chapter.id, "25");
  assert.deepEqual(findSteps("不存在的操作"), []);
});

test("lightweight playback covers every step, without video dependencies", () => {
  for (const chapter of chapters) {
    assert.ok(existsSync(new URL("./narration/" + chapter.id + ".mp3", import.meta.url)));
    for (const [i, step] of chapter.steps.entries()) {
      let previous = -1;
      assert.equal(step.scenes[0].offset, 0);
      for (const scene of step.scenes) {
        assert.ok(scene.offset > previous && step.at + scene.offset < (chapter.steps[i + 1]?.at ?? Infinity));
        assert.ok(existsSync(new URL("./figures/" + scene.figure + ".webp", import.meta.url)));
        previous = scene.offset;
      }
    }
  }
});

test("both formats can be linked directly without affecting unrelated fragments", () => {
  for (const video of [true, false]) {
    assert.deepEqual(parseGuideLink(guideLink(video, "06", 3)), { video, chapter: "06", step: 3 });
    assert.equal(parseGuideLink(guideLink(video))?.video, video);
  }
  assert.equal(parseGuideLink("#help/video/01/0"), null);
  assert.equal(parseGuideLink("#other"), null);
});
