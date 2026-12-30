import type { InputProvider } from "../platform/ports";
import { watchFocus } from "./KeyboardAdapter";

/** Attach pointer listeners for one touch button and return its cleanup callback. */
function bindTouchButton<A extends string>(
  element: HTMLElement,
  action: A,
  active: Map<number, A>,
  hasAction: (target: A) => boolean,
  send: (action: A, down: boolean) => void,
  releasePointer: (e: PointerEvent) => void,
) {
  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    if (active.has(e.pointerId)) return;
    const already = hasAction(action);
    active.set(e.pointerId, action);
    try {
      element.setPointerCapture?.(e.pointerId);
    } catch {
      /* Synthetic events may not support pointer capture. */
    }
    if (!already) send(action, true);
  };
  element.addEventListener("pointerdown", down);
  element.addEventListener("pointerup", releasePointer);
  element.addEventListener("pointercancel", releasePointer);
  element.addEventListener("lostpointercapture", releasePointer);
  return () => {
    element.removeEventListener("pointerdown", down);
    element.removeEventListener("pointerup", releasePointer);
    element.removeEventListener("pointercancel", releasePointer);
    element.removeEventListener("lostpointercapture", releasePointer);
  };
}

/**
 * Translate multi-touch pointer events on on-screen buttons into domain actions.
 * Tracks individual pointer IDs so simultaneous holds (e.g. Left + Jump) stay
 * independent and releases cleanly on pointercancel, lostpointercapture, or blur.
 */
export function touch<A extends string>(
  buttons: ReadonlyMap<HTMLElement, A>,
): InputProvider<A> {
  return {
    connect: (send, suspend) => connectTouchButtons(buttons, send, suspend),
  };
}

/** Bind all touch buttons plus focus-loss release onto one teardown callback. */
function connectTouchButtons<A extends string>(
  buttons: ReadonlyMap<HTMLElement, A>,
  send: (action: A, down: boolean) => void,
  suspend: () => void,
) {
  const active = new Map<number, A>();
  const hasAction = (target: A) => [...active.values()].includes(target);
  const releaseAll = () => {
    const actions = new Set(active.values());
    active.clear();
    for (const action of actions) send(action, false);
  };
  const releasePointer = (e: PointerEvent) => {
    const action = active.get(e.pointerId);
    if (!action) return;
    active.delete(e.pointerId);
    if (!hasAction(action)) send(action, false);
  };
  const cleanups = [
    watchFocus(() => {
      releaseAll();
      suspend();
    }),
    ...[...buttons.entries()].map(([element, action]) =>
      bindTouchButton(element, action, active, hasAction, send, releasePointer),
    ),
  ];
  return () => {
    for (const cleanup of cleanups) cleanup();
    releaseAll();
  };
}
