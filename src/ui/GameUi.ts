import type { ClimberAction } from "../events/types";

export type Screen = "title" | "playing" | "paused" | "gameover";

export interface GameDom {
  readonly panels: ReadonlyMap<Screen, HTMLElement>;
  readonly hudScore: HTMLElement;
  readonly hudBest: HTMLElement;
  readonly hudCheckpoint: HTMLElement;
  readonly hudCheckpointValue: HTMLElement;
  readonly titleBest: HTMLElement;
  readonly finalScore: HTMLElement;
  readonly newBestBadge: HTMLElement;
  readonly rankingList: HTMLElement;
  readonly playButton: HTMLButtonElement;
  readonly pauseButton: HTMLButtonElement;
  readonly resumeButton: HTMLButtonElement;
  readonly pausedRestartButton: HTMLButtonElement;
  readonly pausedTitleButton: HTMLButtonElement;
  readonly gameoverCheckpointButton: HTMLButtonElement;
  readonly gameoverRestartButton: HTMLButtonElement;
  readonly gameoverTitleButton: HTMLButtonElement;
  readonly muteButtons: readonly HTMLButtonElement[];
  readonly motionButtons: readonly HTMLButtonElement[];
  readonly touchToggleButton: HTMLButtonElement;
  readonly touchBindings: ReadonlyMap<HTMLElement, ClimberAction>;
}

/** Find a required element by ID or fail fast with a descriptive error. */
function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing required element #${id}`);
  return element;
}

/** Find a required button element and verify its runtime tag. */
function buttonById(id: string): HTMLButtonElement {
  const element = byId(id);
  if (!(element instanceof HTMLButtonElement))
    throw new Error(`Expected #${id} to be a button`);
  return element;
}

/** Query the four on-screen mobile touch control bindings. */
function queryTouchBindings(): ReadonlyMap<HTMLElement, ClimberAction> {
  return new Map<HTMLElement, ClimberAction>([
    [buttonById("touch-left"), "moveLeft"],
    [buttonById("touch-right"), "moveRight"],
    [buttonById("touch-jump"), "jump"],
    [buttonById("touch-fastfall"), "fastFall"],
  ]);
}

/** Query and validate all DOM elements owned by GameScene. */
export function queryGameDom(): GameDom {
  return {
    panels: new Map<Screen, HTMLElement>([
      ["title", byId("screen-title")],
      ["playing", byId("screen-playing")],
      ["paused", byId("screen-paused")],
      ["gameover", byId("screen-gameover")],
    ]),
    hudScore: byId("hud-score"),
    hudBest: byId("hud-best"),
    hudCheckpoint: byId("hud-checkpoint"),
    hudCheckpointValue: byId("hud-checkpoint-value"),
    titleBest: byId("title-best"),
    finalScore: byId("final-score"),
    newBestBadge: byId("new-best"),
    rankingList: byId("ranking-list"),
    playButton: buttonById("btn-play"),
    pauseButton: buttonById("btn-pause"),
    resumeButton: buttonById("btn-resume"),
    pausedRestartButton: buttonById("btn-restart-paused"),
    pausedTitleButton: buttonById("btn-title-paused"),
    gameoverCheckpointButton: buttonById("btn-checkpoint-gameover"),
    gameoverRestartButton: buttonById("btn-restart-gameover"),
    gameoverTitleButton: buttonById("btn-title-gameover"),
    muteButtons: [
      buttonById("btn-mute-hud"),
      buttonById("btn-mute-title"),
      buttonById("btn-mute-paused"),
    ],
    motionButtons: [
      buttonById("btn-motion-title"),
      buttonById("btn-motion-paused"),
    ],
    touchToggleButton: buttonById("btn-touch-title"),
    touchBindings: queryTouchBindings(),
  };
}

/** Attach a click listener and return its teardown callback. */
export function onClick(target: HTMLElement, handler: () => void) {
  target.addEventListener("click", handler);
  return () => target.removeEventListener("click", handler);
}

/** Sync all Mute button labels and aria-pressed attributes. */
export function syncMuteButtons(dom: GameDom, muted: boolean) {
  for (const button of dom.muteButtons) {
    button.setAttribute("aria-pressed", String(muted));
    button.textContent = muted ? "Sound: Off" : "Sound: On";
  }
}

/** Sync all Reduced Motion button labels and aria-pressed attributes. */
export function syncMotionButtons(dom: GameDom, reduced: boolean) {
  for (const button of dom.motionButtons) {
    button.setAttribute("aria-pressed", String(reduced));
    button.textContent = reduced ? "Motion: Reduced" : "Motion: Full";
  }
}

/** Update checkpoint HUD badge and Game Over Continue button visibility. */
export function syncCheckpointUi(dom: GameDom, block: number) {
  const active = block > 0;
  dom.hudCheckpoint.hidden = !active;
  dom.hudCheckpointValue.textContent = String(block);
  dom.gameoverCheckpointButton.hidden = !active;
  dom.gameoverCheckpointButton.textContent = `Continue (Block ${block})`;
  dom.gameoverRestartButton.classList.toggle("secondary", active);
}

/** Update visible best-score badges on Title and Playing HUD. */
export function syncBestScore(dom: GameDom, best: number) {
  dom.hudBest.textContent = String(best);
  dom.titleBest.hidden = best <= 0;
  dom.titleBest.textContent = `Best: ${best}`;
}

/** Render the local top-5 score list on the Game Over panel. */
export function renderRankingList(
  dom: GameDom,
  ranking: readonly number[],
  finalScore: number,
  isNewBest: boolean,
) {
  dom.finalScore.textContent = `Score: ${finalScore}`;
  dom.newBestBadge.hidden = !isNewBest;
  dom.rankingList.replaceChildren();
  for (const value of ranking) {
    const item = document.createElement("li");
    item.textContent = String(value);
    dom.rankingList.appendChild(item);
  }
}

/** Apply coarse-pointer detection or user override for on-screen touch controls. */
export function applyTouchVisibility(dom: GameDom, visible: boolean) {
  document.body.classList.toggle("touch-visible", visible);
  dom.touchToggleButton.setAttribute("aria-pressed", String(visible));
  dom.touchToggleButton.textContent = visible ? "Touch: On" : "Touch: Off";
}
