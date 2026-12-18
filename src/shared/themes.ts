import type { ThemeDTO, ThemePaletteDTO } from "./types.js";

// The database historically assigns wechat to accounts without a preference.
// These reserved values cannot collide with administrator-created theme slugs.
export const FOLLOW_THEME = "@global";
export const FIXED_WECHAT = "@wechat";
export const CHRISTMAS_THEME = "@christmas";
export const SUNNY_WINTER_THEME = "@sunny-winter";
export const OLD_TOWN_WINTER_THEME = "@old-town-winter";
export const THEME_FONTS = ["system", "sans", "song", "kai"] as const;
export type ThemeFont = typeof THEME_FONTS[number];

export const surfaceDefaults = {
  header: "panel",
  headerText: "text",
  composer: "panel",
  input: "bubbleOther",
  channels: "panel",
  menu: "panel",
  pinned: "panel",
  pinnedText: "text",
  ticker: "panel",
  tickerText: "text",
  bible: "bg",
  bibleText: "text",
  bookshelf: "bg",
  bookshelfText: "text",
} as const;
export type ThemeSurface = keyof typeof surfaceDefaults;

export const defaultPalette = {
  accent: "#1aad19",
  accentDark: "#129611",
  buttonText: "#ffffff",
  bg: "#ededed",
  chatBg: "#ededed",
  panel: "#f7f7f7",
  line: "#d9d9d9",
  text: "#111111",
  muted: "#7b7b7b",
  bubbleOther: "#ffffff",
  bubbleOtherText: "#111111",
  bubbleMine: "#95ec69",
  bubbleMineText: "#111111"
} satisfies ThemePaletteDTO;
// Minimal offline/startup fallback until the server sends its theme library.
export const builtInThemes: ThemeDTO[] = [{ id: "wechat", name: "微信绿", palette: defaultPalette }];

export function selectedTheme(preference: string | undefined, themes: ThemeDTO[]) {
  if (preference === FIXED_WECHAT) return "wechat";
  if (!preference || preference === "wechat") return FOLLOW_THEME;
  return themes.some(theme => theme.id === preference) ? preference : FOLLOW_THEME;
}

export function resolveTheme(themes: ThemeDTO[], preference?: string, globalId?: string) {
  const selected = selectedTheme(preference, themes);
  const id = selected === FOLLOW_THEME ? globalId : selected;
  return themes.find(theme => theme.id === id) || builtInThemes[0];
}
