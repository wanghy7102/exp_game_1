import type { ClimberAction, GameMode } from "../events/types";

export type Screen = "title" | "playing" | "paused" | "gameover";

export interface GameDom {
  readonly panels: ReadonlyMap<Screen, HTMLElement>;
  readonly hudScoreLabel: HTMLElement;
  readonly hudScore: HTMLElement;
  readonly hudBest: HTMLElement;
  readonly hudLivesValue: HTMLElement;
  readonly titleBest: HTMLElement;
  readonly titleBossBest: HTMLElement;
  readonly finalScore: HTMLElement;
  readonly newBestBadge: HTMLElement;
  readonly rankingList: HTMLElement;
  readonly playButton: HTMLButtonElement;
  readonly bossRushButton: HTMLButtonElement;
  readonly pauseButton: HTMLButtonElement;
  readonly resumeButton: HTMLButtonElement;
  readonly pausedRestartButton: HTMLButtonElement;
  readonly pausedTitleButton: HTMLButtonElement;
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
    hudScoreLabel: byId("hud-score-label"),
    hudScore: byId("hud-score"),
    hudBest: byId("hud-best"),
    hudLivesValue: byId("hud-lives-value"),
    titleBest: byId("title-best"),
    titleBossBest: byId("title-boss-best"),
    finalScore: byId("final-score"),
    newBestBadge: byId("new-best"),
    rankingList: byId("ranking-list"),
    playButton: buttonById("btn-play"),
    bossRushButton: buttonById("btn-boss-rush"),
    pauseButton: buttonById("btn-pause"),
    resumeButton: buttonById("btn-resume"),
    pausedRestartButton: buttonById("btn-restart-paused"),
    pausedTitleButton: buttonById("btn-title-paused"),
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

/** Update the Extra-Life HUD counter text. */
export function syncLivesUi(dom: GameDom, lives: number) {
  dom.hudLivesValue.textContent = String(lives);
}

/** Sync the HUD score label and active mode best badge. */
export function syncModeUi(dom: GameDom, mode: GameMode, activeBest: number) {
  dom.hudScoreLabel.textContent = mode === "bossRush" ? "Bosses" : "Score";
  dom.hudBest.textContent = String(activeBest);
}

/** Update visible best-score badges on the Title screen. */
export function syncBestScore(
  dom: GameDom,
  best: number,
  bossRushBest?: number,
) {
  dom.titleBest.hidden = best <= 0;
  dom.titleBest.textContent = `Best: ${best}`;
  if (bossRushBest !== undefined) {
    dom.titleBossBest.hidden = bossRushBest <= 0;
    dom.titleBossBest.textContent = `Boss Rush Best: ${bossRushBest}`;
  }
}

/** Render the local top-5 score list on the Game Over panel. */
export function renderRankingList(
  dom: GameDom,
  ranking: readonly number[],
  finalScore: number,
  isNewBest: boolean,
  mode: GameMode = "climb",
) {
  const label = mode === "bossRush" ? "Bosses" : "Score";
  dom.finalScore.textContent = `${label}: ${finalScore}`;
  dom.newBestBadge.hidden = !isNewBest;
  dom.rankingList.setAttribute(
    "aria-label",
    mode === "bossRush" ? "Top Boss Rush scores" : "Top scores",
  );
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
