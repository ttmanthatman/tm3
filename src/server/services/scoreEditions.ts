import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import type { ScoreEditionSummary } from "../../shared/scoreEdition.js";
import type { MusicScoreLibraryRow } from "./musicScoreLibrary.js";

interface Entry {
  sources: { id: number; file: string; size: number; width: number; height: number }[];
  summary: ScoreEditionSummary;
}

// The private archive is prepared offline. Keep the compressed scores in memory
// and inflate just the index and the requested member, never extract file paths.
async function openArchive(file: string) {
  const zip = await JSZip.loadAsync(await readFile(file));
  const index = zip.file("index.json");
  if (!index) throw new Error("Missing score index");
  const entries: Record<number, Entry> = JSON.parse(await index.async("string"));
  function lookup(row: MusicScoreLibraryRow) {
    const entry = entries[row.id];
    if (!entry || !row.pages.length || entry.sources.length !== row.pages.length) return;
    if (row.pages.every((page, i) => {
      const source = entry.sources[i];
      return page.id === source.id && page.pageIndex === i && page.fileSize === source.size &&
        page.width === source.width && page.height === source.height && path.basename(page.filePath) === source.file;
    })) return entry.summary;
  }
  return { lookup, zip };
}

export function scoreEditionReader(musicScoreDir: string) {
  const file = path.join(musicScoreDir, "..", "score-editions.zip");
  let cached: { stamp: string; result: ReturnType<typeof openArchive> } | undefined;
  return async () => {
    const info = await stat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!info) { cached = undefined; return; }
    const stamp = [info.ino, info.size, info.mtimeMs].join("-");
    if (cached?.stamp !== stamp) cached = { stamp, result: openArchive(file) };
    return cached.result;
  };
}
