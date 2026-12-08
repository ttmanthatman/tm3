import { THEME_STYLES_MAX_BYTES, THEME_STYLES_URL } from "@shared/themeStyles";

let refresh: (() => Promise<void>) | undefined;

export function refreshThemeStyles() {
  return refresh?.() ?? Promise.resolve();
}

export function installThemeStyleUpdates(fallbackCss: string) {
  const style = document.createElement("style");
  style.id = "theme-styles";
  style.textContent = fallbackCss;
  document.head.append(style);
  let controller: AbortController | undefined;
  let active = true;

  const update = async () => {
    if (!active || document.hidden) return;
    controller?.abort();
    const request = new AbortController();
    controller = request;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; request.abort(); }, 15_000);
    try {
      const response = await fetch(THEME_STYLES_URL, { cache: "no-store", signal: request.signal });
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("text/css")) throw new Error("主题样式响应无效");
      const css = await response.text();
      if (!css.trim() || new TextEncoder().encode(css).length > THEME_STYLES_MAX_BYTES) throw new Error("主题样式内容无效");
      if (request.signal.aborted || controller !== request || !active) return;
      if (style.textContent !== css) style.textContent = css;
      style.dataset.revision = response.headers.get("X-Theme-Revision") ?? "";
    } catch (error) {
      if (controller === request && active && (timedOut || !request.signal.aborted)) {
        console.warn("主题样式更新失败，继续使用当前样式", error);
      }
    } finally { clearTimeout(timer); }
  };
  const resume = () => { void update(); };
  const suspend = () => { controller?.abort(); };
  const visibility = () => { if (document.hidden) suspend(); else resume(); };
  refresh = update;
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pageshow", resume);
  window.addEventListener("pagehide", suspend);
  window.addEventListener("online", resume);
  resume();

  return () => {
    if (!active) return;
    active = false;
    suspend();
    if (refresh === update) refresh = undefined;
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pageshow", resume);
    window.removeEventListener("pagehide", suspend);
    window.removeEventListener("online", resume);
    style.remove();
  };
}
