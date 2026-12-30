import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";
import { watchMotion } from "../rendering/Viewport";
import { preferences } from "../storage/Preferences";
import {
  applyTouchVisibility,
  onClick,
  syncMotionButtons,
  syncMuteButtons,
  type GameDom,
  type Screen,
} from "./GameUi";

/** Detect coarse pointer / touch capability safely across browser environments. */
function detectTouchDefault(): boolean {
  try {
    return (
      window.matchMedia("(pointer: coarse)").matches ||
      navigator.maxTouchPoints > 0
    );
  } catch {
    return false;
  }
}

/** Check whether a keyboard event is reserved for browser or IME handling. */
function isModifiedOrComposing(e: KeyboardEvent): boolean {
  return e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing;
}

/** Safely read the current OS reduced-motion preference. */
function readOsReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Return true if the event target is an interactive control or editable field. */
function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    !!target.closest("input,textarea,select,button,a[href],[contenteditable]")
  );
}

/** Wire fresh Escape pause/resume and Enter start/continue shortcuts. */
export function wireGlobalShortcuts(
  getScreen: () => Screen,
  startRun: () => void,
  onGameoverEnter: () => void,
  togglePause: () => void,
) {
  const onGlobalKey = (e: KeyboardEvent) => {
    if (isModifiedOrComposing(e)) return;
    const screen = getScreen();
    if (e.code === "Escape" && (screen === "playing" || screen === "paused")) {
      e.preventDefault();
      togglePause();
      return;
    }
    const canStart =
      (screen === "title" || screen === "gameover") &&
      !isInteractiveTarget(e.target);
    if (e.code === "Enter" && canStart) {
      e.preventDefault();
      if (screen === "gameover") onGameoverEnter();
      else startRun();
    }
  };
  window.addEventListener("keydown", onGlobalKey);
  return () => window.removeEventListener("keydown", onGlobalKey);
}

/** Attach click listeners for mute, reduced-motion, and touch toggle buttons. */
function bindPreferenceButtons(
  dom: GameDom,
  onToggleMute: () => void,
  onToggleMotion: () => void,
  onToggleTouch: () => void,
) {
  return [
    ...dom.muteButtons.map((btn) => onClick(btn, onToggleMute)),
    ...dom.motionButtons.map((btn) => onClick(btn, onToggleMotion)),
    onClick(dom.touchToggleButton, onToggleTouch),
  ];
}

/** Emit mute preference change and sync mute buttons without touching motion. */
function applyMuteState(loop: EventLoop<Events>, dom: GameDom, muted: boolean) {
  syncMuteButtons(dom, muted);
  loop.emit({ type: "audioMuteChanged", muted });
}

/** Subscribe to OS/override motion state and sync motion buttons and EventLoop. */
function applyMotionState(
  loop: EventLoop<Events>,
  dom: GameDom,
  reducedMotion: boolean | null,
  previousStop: () => void,
) {
  previousStop();
  return watchMotion(reducedMotion, (reduced) => {
    syncMotionButtons(dom, reduced);
    loop.emit({ type: "motionPreference", reduced });
  });
}

/** Wire persistent mute, OS-default reduced motion, and touch control toggle. */
export function wireGamePreferences(loop: EventLoop<Events>, dom: GameDom) {
  const store = preferences();
  let prefs = store.read();
  let touchVisible = detectTouchDefault();
  let stopMotion: () => void = () => undefined;
  const setMute = () => {
    prefs = { ...prefs, muted: !prefs.muted };
    store.write(prefs);
    applyMuteState(loop, dom, prefs.muted);
  };
  const setMotion = () => {
    const current = prefs.reducedMotion ?? readOsReducedMotion();
    prefs = { ...prefs, reducedMotion: !current };
    store.write(prefs);
    stopMotion = applyMotionState(loop, dom, prefs.reducedMotion, stopMotion);
  };
  const setTouch = () => {
    touchVisible = !touchVisible;
    applyTouchVisibility(dom, touchVisible);
  };
  applyMuteState(loop, dom, prefs.muted);
  stopMotion = applyMotionState(loop, dom, prefs.reducedMotion, stopMotion);
  applyTouchVisibility(dom, touchVisible);
  return combineUnsubscribes([
    () => stopMotion(),
    ...bindPreferenceButtons(dom, setMute, setMotion, setTouch),
  ]);
}
