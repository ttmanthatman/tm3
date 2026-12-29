import "./features/android/compat";
import { installAutoScrollbars } from "./features/workspaces/autoScrollbars";
import { installThemeStyleUpdates } from "./features/themes/themeStyleUpdates";
import themeCss from "./styles/christmas.css?raw";
import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import "./styles.css";
import "./features/android/layout.css";
import { isChangLiaoShell } from "./nativeShell";
import { APP_VERSION } from "@shared/release";
import { getAppViewportHeight, isAppKeyboardOpen, readAppViewport, subscribeAppViewport } from "./viewport";

document.documentElement.toggleAttribute("data-changliao", isChangLiaoShell());

function syncViewportHeight() {
  let viewport = readAppViewport();
  const keyboardOpen = isAppKeyboardOpen(viewport);
  // iOS can scroll the fixed document to reveal the focused editor. The app
  // already resizes its panels for the keyboard; retaining that root scroll
  // shifts the resized composer upward a second time. Nested readers and the
  // message timeline keep their own scroll positions.
  if (viewport.standalone && keyboardOpen && window.scrollY !== 0) {
    window.scrollTo(0, 0);
    viewport = readAppViewport();
  }
  document.documentElement.toggleAttribute("data-standalone", viewport.standalone);
  document.documentElement.toggleAttribute("data-keyboard-open", keyboardOpen);
  const height = getAppViewportHeight(viewport);
  document.documentElement.style.setProperty("--app-height", `${height}px`);
  document.documentElement.style.setProperty("--keyboard-offset", "0px");
}

syncViewportHeight();
const stopViewport = subscribeAppViewport(syncViewportHeight);

document.addEventListener(
  "gesturestart",
  (event) => {
    event.preventDefault();
  },
  { passive: false }
);

// tokens.css already disables double-tap zoom with touch-action: manipulation.
// Cancelling a second touchend also cancels legitimate clicks on other controls.

if (!navigator.userAgent.includes("ChangLiao/") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(APP_VERSION)}`, { updateViaCache: "none" }).catch(() => {});
  });
}

const app = createApp(App).use(createPinia());
app.onUnmount(stopViewport);
app.onUnmount(installThemeStyleUpdates(themeCss));
app.onUnmount(installAutoScrollbars());
app.mount("#app");
window.dispatchEvent(new Event("team-chat:mounted"));
