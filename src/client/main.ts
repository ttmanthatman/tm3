import { installAutoScrollbars } from "./features/workspaces/autoScrollbars";
import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import "./styles.css";
import { APP_VERSION } from "@shared/release";
import { getAppViewportHeight, isAppKeyboardOpen } from "./viewport";

function syncViewportHeight() {
  const vv = window.visualViewport;
  const layoutHeight = Math.max(window.innerHeight, document.documentElement.clientHeight || 0);
  const active = document.activeElement;
  const editing = active instanceof HTMLElement && (
    active.isContentEditable || active.matches("textarea, input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio])")
  );
  const standalone = window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const keyboardOpen = isAppKeyboardOpen({ layoutHeight, visualHeight: vv?.height, editing });
  // iOS can scroll the fixed document to reveal the focused editor. The app
  // already resizes its panels for the keyboard; retaining that root scroll
  // shifts the resized composer upward a second time. Nested readers and the
  // message timeline keep their own scroll positions.
  if (standalone && keyboardOpen && window.scrollY !== 0) window.scrollTo(0, 0);
  document.documentElement.toggleAttribute("data-keyboard-open", keyboardOpen);
  const height = getAppViewportHeight({
    layoutHeight, visualHeight: vv?.height, visualOffsetTop: vv?.offsetTop, standalone, editing
  });
  document.documentElement.style.setProperty("--app-height", `${height}px`);
  document.documentElement.style.setProperty("--keyboard-offset", "0px");
}

syncViewportHeight();
window.visualViewport?.addEventListener("resize", syncViewportHeight);
window.visualViewport?.addEventListener("scroll", syncViewportHeight);
window.addEventListener("resize", syncViewportHeight);
window.addEventListener("pageshow", syncViewportHeight);
document.addEventListener("focusin", syncViewportHeight);
document.addEventListener("focusout", syncViewportHeight);

document.addEventListener(
  "gesturestart",
  (event) => {
    event.preventDefault();
  },
  { passive: false }
);

let lastTouchEnd = 0;
document.addEventListener(
  "touchend",
  (event) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) event.preventDefault();
    lastTouchEnd = now;
  },
  { passive: false }
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(APP_VERSION)}`, { updateViaCache: "none" }).catch(() => {});
  });
}

const app = createApp(App).use(createPinia());
app.onUnmount(installAutoScrollbars());
app.mount("#app");
