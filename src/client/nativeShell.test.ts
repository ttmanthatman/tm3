import assert from "node:assert/strict";
import test from "node:test";
import {
  isChangLiaoShell,
  notifyNativeAppReady,
  setupNativeShell,
  type NativeBridge
} from "./nativeShell.js";

interface BridgeCall {
  kind: "exitApp" | "hide" | "setBackgroundColor" | "setStyle" | "addListener";
  detail?: { event?: string; color?: string; style?: string };
}

function fakeWindow(bridge?: NativeBridge, userAgent?: string): Window {
  return {
    Capacitor: bridge,
    ...(userAgent === undefined ? {} : { navigator: { userAgent } })
  } as unknown as Window;
}

function recordingBridge(): { bridge: NativeBridge; calls: BridgeCall[]; emitBack: () => void } {
  const calls: BridgeCall[] = [];
  let backHandler: ((state?: { canGoBack?: boolean }) => void) | undefined;
  const bridge: NativeBridge = {
    isNativePlatform: () => true,
    Plugins: {
      App: {
        exitApp: () => calls.push({ kind: "exitApp" }),
        addListener: (event, callback) => {
          calls.push({ kind: "addListener", detail: { event } });
          backHandler = callback;
          return { remove: () => {} };
        }
      },
      StatusBar: {
        setBackgroundColor: async (options) => {
          calls.push({ kind: "setBackgroundColor", detail: { color: options.color } });
        },
        setStyle: async (options) => {
          calls.push({ kind: "setStyle", detail: { style: options.style } });
        }
      },
      SplashScreen: {
        hide: async () => {
          calls.push({ kind: "hide" });
        }
      }
    }
  };
  return {
    bridge,
    calls,
    emitBack: () => {
      assert.ok(backHandler, "backButton listener was never registered");
      backHandler({ canGoBack: false });
    }
  };
}

test("setup stays silent when no Capacitor bridge is injected", () => {
  assert.doesNotThrow(() => setupNativeShell({ onBackButton: () => true }));
  assert.doesNotThrow(() => setupNativeShell({ onBackButton: () => true }, fakeWindow()));
  notifyNativeAppReady();
  notifyNativeAppReady(fakeWindow());
});

test("native back button consumes overlays first and exits only when nothing is open", () => {
  const shell = recordingBridge();
  let overlayOpen = true;
  setupNativeShell({ onBackButton: () => overlayOpen }, fakeWindow(shell.bridge));

  shell.emitBack();
  assert.deepEqual(
    shell.calls.filter((call) => call.kind === "exitApp"),
    [],
    "overlay open must not exit the app"
  );

  overlayOpen = false;
  shell.emitBack();
  assert.equal(shell.calls.filter((call) => call.kind === "exitApp").length, 1);
});

test("setup styles the status bar for the light chat theme", () => {
  const shell = recordingBridge();
  setupNativeShell({ onBackButton: () => false }, fakeWindow(shell.bridge));
  const colorCall = shell.calls.find((call) => call.kind === "setBackgroundColor");
  const styleCall = shell.calls.find((call) => call.kind === "setStyle");
  assert.equal(colorCall?.detail?.color, "#ededed");
  assert.equal(styleCall?.detail?.style, "LIGHT");
});

test("app ready hides the native splash screen", () => {
  const shell = recordingBridge();
  notifyNativeAppReady(fakeWindow(shell.bridge));
  assert.equal(shell.calls.filter((call) => call.kind === "hide").length, 1);
});

const CHANGLIAO_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36 ChangLiao/1.2";

test("isChangLiaoShell detects the ChangLiao UA marker only", () => {
  assert.equal(isChangLiaoShell(fakeWindow(undefined, CHANGLIAO_UA)), true);
  assert.equal(
    isChangLiaoShell(
      fakeWindow(
        undefined,
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36"
      )
    ),
    false,
    "plain Chrome UA must not be detected as the shell"
  );
  assert.equal(
    isChangLiaoShell(fakeWindow()),
    false,
    "a window without navigator is not the shell"
  );
});

test("ChangLiao shell installs changLiaoBack and delegates to onBackButton", () => {
  const win = fakeWindow(undefined, CHANGLIAO_UA);
  let overlayOpen = true;
  const cleanup = setupNativeShell({ onBackButton: () => overlayOpen }, win);

  assert.equal(typeof win.changLiaoBack, "function", "changLiaoBack must be installed");
  assert.equal(win.changLiaoBack?.(), true, "open overlay must consume the back event");
  overlayOpen = false;
  assert.equal(win.changLiaoBack?.(), false, "root screen must report not consumed");

  cleanup();
  assert.equal(win.changLiaoBack, undefined, "cleanup must delete changLiaoBack");
  cleanup();
  assert.equal(win.changLiaoBack, undefined, "repeated cleanup stays safe");
});

test("Capacitor setup does not install changLiaoBack and cleanup removes the bridge listener", () => {
  const shell = recordingBridge();
  const win = fakeWindow(shell.bridge);
  const removals: number[] = [];
  let backHandler: ((state?: { canGoBack?: boolean }) => void) | undefined;
  shell.bridge.Plugins!.App!.addListener = (event, callback) => {
    shell.calls.push({ kind: "addListener", detail: { event } });
    backHandler = callback;
    return { remove: () => removals.push(1) };
  };
  const cleanup = setupNativeShell({ onBackButton: () => false }, win);

  assert.equal(win.changLiaoBack, undefined, "Capacitor shell keeps its own backButton path");
  assert.equal(
    shell.calls.some((call) => call.kind === "addListener" && call.detail?.event === "backButton"),
    true
  );
  assert.ok(backHandler, "backButton listener was registered");
  backHandler({ canGoBack: false });
  assert.equal(shell.calls.filter((call) => call.kind === "exitApp").length, 1);
  cleanup();
  assert.equal(removals.length, 1, "cleanup removes the Capacitor listener");
});
