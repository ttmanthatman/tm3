/** Reveal the scrollbar for wheel, touch and programmatic scrolling alike. */
export function installAutoScrollbars() {
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();
  // Older WebKit does not repaint ::-webkit-scrollbar-thumb on :hover alone.
  // Track pointer boundary crossings only on desktop engines needing the fallback.
  const hoverFallback = !CSS.supports("scrollbar-color", "auto") && matchMedia("(hover: hover) and (pointer: fine)").matches;
  const hovered = new Set<Element>();
  function enter(event: MouseEvent) {
    for (const node of event.composedPath()) {
      if (!(node instanceof Element)) continue;
      if (event.relatedTarget instanceof Node && node.contains(event.relatedTarget)) break;
      const style = getComputedStyle(node);
      if ([style.overflowX, style.overflowY].some(value => value === "auto" || value === "scroll")) {
        node.setAttribute("data-scroll-hover", "");
        hovered.add(node);
      }
    }
  }
  function leave(event: MouseEvent) {
    for (const node of hovered) {
      if (event.relatedTarget instanceof Node && node.contains(event.relatedTarget)) continue;
      node.removeAttribute("data-scroll-hover");
      hovered.delete(node);
    }
  }
  function clear() {
    for (const node of hovered) node.removeAttribute("data-scroll-hover");
    hovered.clear();
    for (const [element, timer] of timers) {
      clearTimeout(timer);
      element.removeAttribute("data-scroll-active");
    }
    timers.clear();
  }
  function scroll(event: Event) {
    const element = event.target === document ? document.documentElement : event.target;
    if (!(element instanceof Element)) return;
    clearTimeout(timers.get(element));
    element.setAttribute("data-scroll-active", "");
    timers.set(element, setTimeout(() => {
      element.removeAttribute("data-scroll-active");
      timers.delete(element);
    }, 900));
  }
  function visibility() { if (document.hidden) clear(); }
  if (hoverFallback) {
    document.addEventListener("mouseover", enter);
    document.addEventListener("mouseout", leave);
  }
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  document.addEventListener("visibilitychange", visibility);
  return () => {
    document.removeEventListener("mouseover", enter);
    document.removeEventListener("mouseout", leave);
    document.removeEventListener("scroll", scroll, true);
    document.removeEventListener("visibilitychange", visibility);
    clear();
  };
}
