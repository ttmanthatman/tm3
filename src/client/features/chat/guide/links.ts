export type GuideLink = { video: boolean; chapter?: string; step?: number };

export function guideLink(video: boolean, chapter?: string, index = 0) {
  const root = video ? "#help/video" : "#help/text";
  return chapter ? `${root}/${chapter}/${index + 1}` : root;
}

export function parseGuideLink(hash: string): GuideLink | null {
  const match = /^#help\/(text|video)(?:\/(\d{2})\/([1-9]\d?))?$/.exec(hash);
  if (!match) return null;
  return { video: match[1] === "video", chapter: match[2], step: match[3] ? Number(match[3]) - 1 : 0 };
}
