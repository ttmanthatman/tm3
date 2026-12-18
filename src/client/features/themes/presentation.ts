import { watch, type ComputedRef } from "vue";
import { surfaceDefaults, type ThemeFont } from "@shared/themes";
import type { ThemeDTO } from "@shared/types";

export function themeBubbleStyle(theme: ThemeDTO, mine: boolean) {
  const bubble = theme.resources?.bubble;
  if (!bubble) return;
  const end = mine ? bubble.mineEnd : bubble.otherEnd;
  return {
    borderRadius: bubble.radius === undefined ? undefined : bubble.radius + "px",
    border: bubble.border && "1px solid " + bubble.border,
    boxShadow: bubble.shadow ? "inset 0 0 0 1px #2347661a, 0 2px 6px #23476624" : undefined,
    backgroundImage: end && `linear-gradient(145deg, ${mine ? theme.palette.bubbleMine : theme.palette.bubbleOther}, ${end})`
  };
}

export function themeCoverStyle(theme: ThemeDTO) {
  const art = theme.resources;
  const image = art?.cover ?? art?.landscape?.image;
  if (image) return {
    background: `linear-gradient(110deg, #142b3fe6, #142b3f88 43%, transparent 80%), url("${image}") center ${art?.coverY ?? 50}% / cover`
  };
}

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
  for (const [key, value] of Object.entries(theme.resources?.chrome ?? {})) properties["--pack-" + key] = value;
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
