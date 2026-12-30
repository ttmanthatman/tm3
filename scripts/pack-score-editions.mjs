// Bundle only the supplied transcriptions. Never copy source images, PDFs or scripts.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";

const [, , source, target] = process.argv;
if (!source || !target) throw new Error("Usage: node scripts/pack-score-editions.mjs <batch> <score-editions.zip>");
const read = name => readFile(path.join(source, name));
async function data(name, prefix) {
  const text = (await read(name)).toString().trim();
  if (!text.startsWith(prefix) || !text.endsWith(";")) throw new Error("Invalid " + name);
  return JSON.parse(text.slice(prefix.length, -1));
}
const catalog = await data("catalog.js", "const LIB=");
const formats = await data("exports.js", "const EXPORTS=");
const manifest = JSON.parse(await read("manifest.json"));
const pages = new Map(manifest.pages.map(p => [p.id, p]));
const archive = new JSZip();
const index = {};
let melodies = 0;
for (const { score, pages: sheets } of catalog) {
  if (!Number.isSafeInteger(score) || score <= 0 || index[score] || !sheets.length) throw new Error("Invalid score number");
  const master = await read("masters/" + score + ".score.json");
  const parsed = JSON.parse(master);
  if (parsed.score !== score || parsed.pages.length !== sheets.length || parsed.format !== "numbered-score") throw new Error("Invalid master " + score);
  const sources = sheets.map((p, i) => {
    const ref = pages.get(p.id);
    if (p.score !== score || p.index !== i || ref?.score !== score || ref.index !== i ||
        ref.width !== p.width || ref.height !== p.height || parsed.pages[i].id !== p.id ||
        p.playOrder?.some(step => !p.melody?.[step.measure - 1])) throw new Error("Invalid page in " + score);
    pages.delete(p.id);
    return { id: p.id, file: ref.file, size: ref.size, width: p.width, height: p.height };
  });
  const melody = sheets.some(p => p.melody?.length);
  const summary = {
    title: sheets[0].displayTitle, melody, key: sheets[0].key,
    repeat: sheets.some(p => p.playOrder?.length > 0),
    review: sheets.some(p => p.inferredBars?.length > 0),
    search: sheets.flatMap(p => [p.displayTitle, p.credits, ...p.lyrics.flat()]).join(" ")
  };
  index[score] = { sources, summary };
  const details = sheets.map(p => {
    const { id, index, width, height, kind, key, meter, tempo, credits, footer, displayTitle, status, flags,
      unitIssues, dirText, lyrics, grid, melody, playOrder, inferredBars } = p;
    return { id, index, width, height, kind, key, meter, tempo, credits, footer, displayTitle, status, flags,
      unitIssues, dirText, lyrics, grid, melody: melody ?? [], playOrder, inferredBars: inferredBars ?? [] };
  });
  archive.file(score + "/view", JSON.stringify({ pages: details, notes: formats[score].notes }));
  archive.file(score + "/master", master);
  if (melody) {
    melodies++;
    for (const ext of ["mid", "musicxml"]) {
      const file = await read("export/" + ext + "/" + score + "." + ext);
      if (!file.length) throw new Error("Empty " + ext + " in " + score);
      archive.file(score + "/" + ext, file);
    }
  }
}
if (pages.size || catalog.length !== manifest.total) throw new Error("Incomplete catalog");
archive.file("index.json", JSON.stringify(index));
await writeFile(target, await archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), { flag: "wx", mode: 0o600 });
console.log({ scores: catalog.length, melodies, pages: manifest.pages.length });
