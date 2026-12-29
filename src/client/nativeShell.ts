// 与安卓壳（Capacitor server.url 模式）协作的原生能力入口。
// 网页端没有注入的 Capacitor 桥，所有调用都必须优雅退化为无操作，
// 因此这里只通过 window.Capacitor 动态探测，不引入任何原生依赖包。

interface NativeAppPlugin {
  exitApp?: () => void;
  addListener?: (
    event: "backButton",
    callback: (state?: { canGoBack?: boolean }) => void
  ) => { remove: () => void };
}

interface NativeStatusBarPlugin {
  setBackgroundColor?: (options: { color: string }) => Promise<void>;
  setStyle?: (options: { style: "LIGHT" | "DARK" | "DEFAULT" }) => Promise<void>;
}

interface NativeSplashScreenPlugin {
  hide?: (options?: { fadeOutDuration?: number }) => Promise<void>;
}

export interface NativeBridge {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: NativeAppPlugin;
    StatusBar?: NativeStatusBarPlugin;
    SplashScreen?: NativeSplashScreenPlugin;
  };
}

declare global {
  interface Window {
    Capacitor?: NativeBridge;
    /** 新安卓壳通过 evaluateJavascript("window.changLiaoBack && window.changLiaoBack()") 调用；true = 网页已消费返回事件。 */
    changLiaoBack?: () => boolean;
  }
}

const THEME_COLOR = "#ededed";

function hostWindow(source?: Window): Window | undefined {
  if (source) return source;
  return typeof window === "undefined" ? undefined : window;
}

export function nativeBridge(source?: Window): NativeBridge | undefined {
  return hostWindow(source)?.Capacitor;
}

export function isNativeShell(source?: Window): boolean {
  const bridge = nativeBridge(source);
  return !!bridge?.isNativePlatform?.();
}

// 新安卓壳不注入 Capacitor 桥，只靠 UA 标识 `ChangLiao/` 识别。
export function isChangLiaoShell(source?: Window): boolean {
  const agent = hostWindow(source)?.navigator?.userAgent;
  const userAgent =
    typeof agent === "string" ? agent : typeof navigator === "undefined" ? "" : navigator.userAgent;
  return userAgent.includes("ChangLiao/");
}

/**
 * 返回 True 表示返回事件已被界面的浮层/面板消费；
 * 返回 False 时由原生侧按默认行为退出应用。
 */
export type NativeBackConsumer = () => boolean;

/** 撤销 setupNativeShell 安装的监听与全局钩子；已撤销时重复调用无副作用。 */
export type NativeShellCleanup = () => void;

export function setupNativeShell(
  options: { onBackButton: NativeBackConsumer },
  source?: Window
): NativeShellCleanup {
  const win = hostWindow(source);
  const bridge = nativeBridge(source);
  const removals: Array<() => void> = [];
  if (bridge?.isNativePlatform?.()) {
    const app = bridge.Plugins?.App;
    const registration = app?.addListener?.("backButton", () => {
      if (!options.onBackButton()) app.exitApp?.();
    });
    if (registration) removals.push(() => registration.remove());
    const statusBar = bridge.Plugins?.StatusBar;
    // 主题色是浅色，状态栏文字用深色图标保持可读。
    void statusBar?.setBackgroundColor?.({ color: THEME_COLOR })?.catch?.(() => {});
    void statusBar?.setStyle?.({ style: "LIGHT" })?.catch?.(() => {});
  } else if (win && isChangLiaoShell(win)) {
    // 新安卓壳没有 Capacitor 桥：原生返回键经由 evaluateJavascript 调用这里。
    const changLiaoBack = () => options.onBackButton();
    win.changLiaoBack = changLiaoBack;
    removals.push(() => {
      if (win.changLiaoBack === changLiaoBack) delete win.changLiaoBack;
    });
  }
  return () => {
    while (removals.length) removals.pop()?.();
  };
}

export function notifyNativeAppReady(source?: Window): void {
  const bridge = nativeBridge(source);
  if (!bridge?.isNativePlatform?.()) return;
  void bridge.Plugins?.SplashScreen?.hide?.()?.catch?.(() => {});
}
