import { readFile, writeFile } from "node:fs/promises";
import { AUDIOBOOK_PREPROCESSOR } from "../shared/audiobook.js";
import { audiobookPlanSchema, prepareAudiobook, readAudiobookSource } from "../server/audiobooks/source.js";

const [action, filename, input, output] = process.argv.slice(2);

async function main() {
  if (action === "extract" && filename && input && !output) {
    const source = await readAudiobookSource(filename);
    await writeFile(input, JSON.stringify(source, null, 2), { flag: "wx" });
    console.log(`提取了 ${source.blocks.length} 段，未请求语音合成。`);
    return;
  }
  if (action === "reviewed" && filename && input && output) {
    const source = await readAudiobookSource(filename);
    const reviewed: unknown = JSON.parse(await readFile(input, "utf8"));
    const plan = audiobookPlanSchema.parse(Array.isArray(reviewed) ? {
      version: 1, revision: source.revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true, omit: reviewed
    } : reviewed);
    const included = prepareAudiobook(source, plan);
    await writeFile(output, JSON.stringify(plan, null, 2), { flag: "wx" });
    console.log(`原文校验通过：应用 ${plan.omit.length} 个排除范围，剩余 ${included.length} 个可朗读片段。`);
    return;
  }
  throw new Error("用法：prepare-audiobook.ts extract <EPUB> <原文 JSON> 或 reviewed <EPUB> <已审阅的排除范围 JSON> <导入文件 JSON>");
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
