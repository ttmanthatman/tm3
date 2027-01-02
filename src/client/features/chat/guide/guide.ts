import contents from "./chapters.json";

export const chapters = contents;
export type Chapter = (typeof chapters)[number];

export const groups = [
  { label: "聊天入门", start: 1, end: 4 },
  { label: "手写表情", start: 5, end: 6 },
  { label: "彼此关怀", start: 7, end: 8 },
  { label: "读经查经", start: 9, end: 13 },
  { label: "图书室", start: 14, end: 16 },
  { label: "诗歌曲谱", start: 17, end: 19 },
  { label: "聚会分享", start: 20, end: 21 },
  { label: "AI 与设置", start: 22, end: 24 },
  { label: "宽屏分屏", start: 25, end: 25 }
];

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/人工智能/g, "ai").replace(/曲谱/g, "歌谱")
    .replace(/语音识别/g, "语音转文字").replace(/艾特/g, "@").replace(/[\s「」、]/g, "");
}

export function findSteps(query: string) {
  const words = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  if (!words.length) return [];
  return chapters.flatMap(chapter => chapter.steps.flatMap((step, index) => {
    const name = normalize(step.name);
    const text = normalize([step.text, ...(step.pictures ?? []).map(p => p.caption)].join(" "));
    const title = normalize(chapter.title);
    let score = 0;
    for (const word of words) {
      if (name.includes(word)) score += 4;
      else if (text.includes(word)) score += 2;
      else if (title.includes(word)) score++;
      else return [];
    }
    return [{ chapter, step, index, score }];
  })).sort((a, b) => b.score - a.score);
}

export function stepAtTime(chapter: Chapter, seconds: number) {
  let index = 0;
  while (index + 1 < chapter.steps.length && chapter.steps[index + 1].at <= seconds) index++;
  return index;
}
