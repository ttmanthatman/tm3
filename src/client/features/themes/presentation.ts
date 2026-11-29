import { watch, type ComputedRef } from "vue";
import { surfaceDefaults, type ThemeFont } from "@shared/themes";
import type { ThemeDTO } from "@shared/types";

export const winterWallpaper = "/images/winter-zhengzhou-clear-sky.webp";
const fonts: Record<Exclude<ThemeFont, "system">, string> = {
  sans: '"PingFang SC", "Microsoft YaHei", sans-serif',
  song: '"Songti SC", "STSong", "Noto Serif CJK SC", serif',
  kai: '"Kaiti SC", "KaiTi", "STKaiti", serif'
};

export function themeProperties(theme: ThemeDTO) {
  const properties: Record<string, string> = {};
  for (const [field, value] of Object.entries(theme.palette)) {
    const property = field.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
    const prefix = Object.hasOwn(surfaceDefaults, field) ? "--skin-" : "--";
    properties[prefix + property] = value;
  }
  if (theme.font && theme.font !== "system") properties["--skin-font"] = fonts[theme.font];
  return properties;
}

// Teleported menus and reading dialogs also inherit the active account's palette.
export function useDocumentTheme(theme: ComputedRef<ThemeDTO>) {
  watch(theme, (current, _, cleanup) => {
    const style = document.documentElement.style;
    const properties = themeProperties(current);
    for (const [key, value] of Object.entries(properties)) style.setProperty(key, value);
    cleanup(() => {
      for (const key of Object.keys(properties)) style.removeProperty(key);
    });
  }, { immediate: true });
}
