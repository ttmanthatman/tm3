import { ConverterFactory, Locale } from "opencc-js/t2cn";

const SEARCH_VARIANT_MAP: Record<string, string> = {
  祢: "你",
  祂: "他"
};

const toSimplified = ConverterFactory(Locale.from.hk, Locale.from.tw, Locale.to.cn);

function normalizeChineseForSearch(text: string): string {
  return text
    .trim()
    .toLocaleLowerCase()
    .replace(/[祢祂]/g, char => SEARCH_VARIANT_MAP[char] || char);
}

export function createChineseSearchMatcher(query: string): (value: string) => boolean {
  const normalized = normalizeChineseForSearch(query);
  if (!normalized) return () => true;

  const simplified = toSimplified(normalized);
  return value => {
    const text = normalizeChineseForSearch(value);
    // Keep literal matches when phrase conversion depends on the surrounding characters.
    return text.includes(normalized) || toSimplified(text).includes(simplified);
  };
}
