export const THEME_STYLES_PATH = "src/client/styles/christmas.css";
export const THEME_STYLES_URL = "/api/theme-styles.css";
export const THEME_STYLES_EVENT = "theme-styles:updated";
export const THEME_STYLES_MAX_BYTES = 48 * 1024;

export interface ThemeStylesStatus {
  revision: string;
  commit: string | null;
  baseCommit: string | null;
}
