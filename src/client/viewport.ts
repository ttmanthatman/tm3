interface AppViewport {
  layoutHeight: number;
  visualHeight?: number;
  visualOffsetTop?: number;
  standalone: boolean;
  editing: boolean;
}

export function readAppViewport(): AppViewport {
  const active = document.activeElement;
  const editing = active instanceof HTMLElement && (
    active.isContentEditable || active.matches("textarea, input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio])")
  );
  return {
    layoutHeight: Math.max(window.innerHeight, document.documentElement.clientHeight || 0),
    visualHeight: window.visualViewport?.height,
    visualOffsetTop: window.visualViewport?.offsetTop,
    standalone: window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    editing
  };
}

/** Keep every panel on the same viewport and focus lifecycle as the app shell. */
export function subscribeAppViewport(update: () => void): () => void {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", update);
  viewport?.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  window.addEventListener("pageshow", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", update);
  return () => {
    viewport?.removeEventListener("resize", update);
    viewport?.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    window.removeEventListener("pageshow", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", update);
  };
}

export function isAppKeyboardOpen({ layoutHeight, visualHeight, editing }: Pick<AppViewport, "layoutHeight" | "visualHeight" | "editing">): boolean {
  return editing && visualHeight !== undefined && layoutHeight - visualHeight > 100;
}

export function getAppViewportHeight(viewport: AppViewport): number {
  const { layoutHeight, visualHeight, visualOffsetTop = 0, standalone } = viewport;
  if (visualHeight === undefined) return layoutHeight;

  // Home Screen apps can report a visual viewport shorter by the status-bar
  // inset even without a keyboard. Do not turn that discrepancy into a footer
  // gap. A focused editor plus a substantial reduction indicates a keyboard.
  const keyboardOpen = isAppKeyboardOpen(viewport);
  if (standalone && !keyboardOpen) return layoutHeight;
  return Math.min(layoutHeight, Math.max(1, Math.floor(visualHeight + visualOffsetTop)));
}
