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
export const builtInThemes: ThemeDTO[] = [
  { id: "wechat", name: "微信绿", palette: { ...defaultPalette } },
  {
    id: "jade",
    name: "竹影",
    palette: {
      ...defaultPalette,
      accent: "#0f8f72",
      accentDark: "#0a6f5d",
      bg: "#e8efed",
      chatBg: "#edf4f1",
      panel: "#f7faf8",
      line: "#cfded9",
      text: "#13201d",
      muted: "#64756f",
      bubbleOther: "#ffffff",
      bubbleMine: "#bfead8"
    }
  },
  {
    id: "paper",
    name: "纸墨",
    palette: {
      ...defaultPalette,
      accent: "#33658a",
      accentDark: "#274c68",
      bg: "#f1f0ea",
      chatBg: "#f6f5ef",
      panel: "#fbfaf6",
      line: "#ddd8ca",
      text: "#202124",
      muted: "#6f6a61",
      bubbleOther: "#ffffff",
      bubbleMine: "#d7e7f3"
    }
  },
  {
    id: "night",
    name: "夜航",
    palette: {
      ...defaultPalette,
      accent: "#35a7ff",
      accentDark: "#1e7ec4",
      buttonText: "#07131f",
      bg: "#171b20",
      chatBg: "#1d232a",
      panel: "#222932",
      line: "#3a4450",
      text: "#f5f7fa",
      muted: "#a8b3bf",
      bubbleOther: "#2c343e",
      bubbleOtherText: "#f5f7fa",
      bubbleMine: "#245d82",
      bubbleMineText: "#ffffff"
    }
  },
  {
    id: SUNNY_WINTER_THEME, name: "晴朗冬日 · 二七塔雪霁",
    font: "system", wallpaper: "sunny-winter",
    palette: {
      accent: "#226599", accentDark: "#174d78", buttonText: "#ffffff",
      bg: "#f1f4f7", chatBg: "#c9e4f5", panel: "#fffaf1", line: "#cbd8e1",
      text: "#20374c", muted: "#51677a", bubbleOther: "#fffaf0", bubbleOtherText: "#332d25",
      bubbleMine: "#cceaff", bubbleMineText: "#112f4a",
      header: "#f0f8ff", headerText: "#183d60", composer: "#f6f8fa",
      input: "#ffffff", channels: "#f2f7fb", menu: "#fffaf1",
      pinned: "#fff0cf", pinnedText: "#5f401b", ticker: "#265a82", tickerText: "#fffaf1",
      bible: "#fffaf0", bibleText: "#352f29", bookshelf: "#edf5fa", bookshelfText: "#20374c"
    }
  },
  {
    id: OLD_TOWN_WINTER_THEME, name: "晴朗冬日 · 老城暖阳",
    font: "system", wallpaper: "old-town-winter",
    palette: {
      accent: "#875234", accentDark: "#663c26", buttonText: "#ffffff",
      bg: "#f6f2eb", chatBg: "#d3e7f6", panel: "#fff9f0", line: "#ded2c3",
      text: "#303d48", muted: "#5d6065", bubbleOther: "#fff8ed", bubbleOtherText: "#332d27",
      bubbleMine: "#f5dfc2", bubbleMineText: "#422d24",
      header: "#edf6fc", headerText: "#24465f", composer: "#faf3e8",
      input: "#fffdf9", channels: "#f4eee5", menu: "#fff8ed",
      pinned: "#f7e6c8", pinnedText: "#624321", ticker: "#345771", tickerText: "#fff9ec",
      bible: "#fff9ef", bibleText: "#352d26", bookshelf: "#f5eee3", bookshelfText: "#303d48"
    }
  },
  {
    id: CHRISTMAS_THEME, name: "圣诞 · 冬夜公园",
    font: "system", wallpaper: "winter", snowfall: true, snowCaps: true,
    palette: {
      accent: "#a43743", accentDark: "#842735", buttonText: "#fff9eb",
      bg: "#f4f1e5", chatBg: "#20483e", panel: "#fcf7e9", line: "#d6cbb4",
      text: "#253f34", muted: "#625f52", bubbleOther: "#fff8e7", bubbleOtherText: "#253c31",
      bubbleMine: "#a43743", bubbleMineText: "#fff9eb",
      header: "#193f34", headerText: "#fff6dc", composer: "#eae6d7",
      input: "#fffdf4", channels: "#f5efdf", menu: "#fff8ea",
      pinned: "#f5e6c0", pinnedText: "#653e1e", ticker: "#36564a", tickerText: "#ffefcb",
      bible: "#f4f0df", bibleText: "#283f33", bookshelf: "#e1e8da", bookshelfText: "#263f33"
    }
  }
];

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
