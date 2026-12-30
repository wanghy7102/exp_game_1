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

/** Wire fresh Escape pause/resume and Enter start/restart shortcuts. */
export function wireGlobalShortcuts(
  getScreen: () => Screen,
  startRun: () => void,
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
      startRun();
    }
  };
  window.addEventListener("keydown", onGlobalKey);
  return () => window.removeEventListener("keydown", onGlobalKey);
}

/** Wire persistent mute, OS-default reduced motion, and touch control toggle. */
export function wireGamePreferences(loop: EventLoop<Events>, dom: GameDom) {
  const store = preferences();
  let prefs = store.read();
  let touchVisible = detectTouchDefault();
  let stopMotion: () => void = () => undefined;

  const applyMotion = () => {
    stopMotion();
    stopMotion = watchMotion(prefs.reducedMotion, (reduced) => {
      syncMotionButtons(dom, reduced);
      loop.emit({ type: "motionPreference", reduced });
    });
  };
  const applyMute = () => {
    syncMuteButtons(dom, prefs.muted);
    loop.emit({ type: "audioMuteChanged", muted: prefs.muted });
  };
  const updatePrefs = (patch: Partial<typeof prefs>) => {
    prefs = { ...prefs, ...patch };
    store.write(prefs);
  };
  applyMute();
  applyMotion();
  applyTouchVisibility(dom, touchVisible);
  return combineUnsubscribes([
    () => stopMotion(),
    ...dom.muteButtons.map((btn) =>
      onClick(btn, () => {
        updatePrefs({ muted: !prefs.muted });
        applyMute();
      }),
    ),
    ...dom.motionButtons.map((btn) =>
      onClick(btn, () => {
        const current = prefs.reducedMotion ?? readOsReducedMotion();
        updatePrefs({ reducedMotion: !current });
        applyMotion();
      }),
    ),
    onClick(dom.touchToggleButton, () => {
      touchVisible = !touchVisible;
      applyTouchVisibility(dom, touchVisible);
    }),
  ]);
}
