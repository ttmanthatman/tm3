import type { ObjectDirective } from "vue";

type Dismiss = () => void;
const listeners = new WeakMap<HTMLElement, { dismiss: Dismiss; abort: AbortController }>();

/** A click can target the backdrop as the common ancestor of a drag's start and end. */
export const vBackdropClick: ObjectDirective<HTMLElement, Dismiss> = {
  mounted(el, { value }) {
    const state = { dismiss: value, abort: new AbortController() };
    listeners.set(el, state);
    const options = { capture: true, signal: state.abort.signal };
    let pointer: number | null = null;
    let releasedOnBackdrop = false;

    el.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary) return;
      pointer = event.button === 0 && event.target === el ? event.pointerId : null;
      releasedOnBackdrop = false;
    }, options);
    el.addEventListener("pointerup", (event) => {
      if (!event.isPrimary) return;
      releasedOnBackdrop = event.pointerId === pointer && event.target === el &&
        el.ownerDocument.elementFromPoint(event.clientX, event.clientY) === el;
      pointer = null;
    }, options);
    el.addEventListener("pointercancel", (event) => {
      if (event.pointerId === pointer) pointer = null;
    }, options);
    el.addEventListener("click", (event) => {
      const dismiss = releasedOnBackdrop && event.target === el && event.detail > 0;
      releasedOnBackdrop = false;
      if (dismiss) state.dismiss();
    }, options);
  },
  updated(el, { value }) {
    const state = listeners.get(el);
    if (state) state.dismiss = value;
  },
  beforeUnmount(el) {
    listeners.get(el)?.abort.abort();
    listeners.delete(el);
  }
};
