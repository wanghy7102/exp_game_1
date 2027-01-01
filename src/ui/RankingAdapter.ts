import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, GameMode } from "../events/types";
import {
  bossRushRankingKey,
  climbRankingKey,
  localRanking,
  readLocalRanking,
} from "../storage/StorageAdapter";
import {
  onClick,
  renderRankingList,
  syncBestScore,
  syncLivesUi,
  syncModeUi,
  type GameDom,
  type Screen,
} from "./GameUi";

export interface UiHandlers {
  readonly setScreen: (screen: Screen) => void;
  readonly startRun: () => void;
  readonly startBossRush: () => void;
  readonly restartRun: () => void;
  readonly togglePause: () => void;
  readonly resume: () => void;
  readonly goTitle: () => void;
  readonly getMode: () => GameMode;
  readonly getClimbBest: () => number;
  readonly getBossRushBest: () => number;
  readonly setBest: (mode: GameMode, next: number) => void;
}

/** Return the localStorage ranking key owning a given GameMode. */
function rankingKeyFor(mode: GameMode): string {
  return mode === "bossRush" ? bossRushRankingKey : climbRankingKey;
}

/** Read the cached best score for a given GameMode. */
function bestFor(handlers: UiHandlers, mode: GameMode): number {
  return mode === "bossRush"
    ? handlers.getBossRushBest()
    : handlers.getClimbBest();
}

/** Persist final score under the active mode key and show game over ranking. */
function createSubmitRunHandler(
  dom: GameDom,
  rankingLimit: number,
  handlers: UiHandlers,
  getScore: () => number,
  getRunId: () => number,
  isDisposed: () => boolean,
) {
  return () => {
    const runMode = handlers.getMode();
    const runId = getRunId();
    const key = rankingKeyFor(runMode);
    const ranking = localRanking(rankingLimit, undefined, key);
    const finalScore = getScore();
    const priorBest =
      readLocalRanking(rankingLimit, undefined, key)[0] ??
      bestFor(handlers, runMode);
    const isNewBest = finalScore > priorBest;
    handlers.setBest(runMode, Math.max(priorBest, finalScore));
    syncBestScore(dom, handlers.getClimbBest(), handlers.getBossRushBest());
    syncModeUi(dom, runMode, bestFor(handlers, runMode));
    renderRankingList(dom, [finalScore], finalScore, isNewBest, runMode);
    void ranking
      .submit(finalScore)
      .then((top) => {
        if (isDisposed()) return;
        handlers.setBest(runMode, top[0] ?? bestFor(handlers, runMode));
        syncBestScore(dom, handlers.getClimbBest(), handlers.getBossRushBest());
        if (runId !== getRunId()) return;
        syncModeUi(dom, runMode, bestFor(handlers, runMode));
        renderRankingList(dom, top, finalScore, isNewBest, runMode);
      })
      .catch(() => undefined);
    handlers.setScreen("gameover");
  };
}

/** Attach click listeners for title, HUD, pause, and game-over buttons. */
function bindPanelButtons(dom: GameDom, h: UiHandlers) {
  return [
    onClick(dom.playButton, h.startRun),
    onClick(dom.bossRushButton, h.startBossRush),
    onClick(dom.pauseButton, h.togglePause),
    onClick(dom.resumeButton, h.resume),
    onClick(dom.pausedRestartButton, h.restartRun),
    onClick(dom.gameoverRestartButton, h.restartRun),
    onClick(dom.pausedTitleButton, h.goTitle),
    onClick(dom.gameoverTitleButton, h.goTitle),
  ];
}

/** Sync Title best badges and active mode HUD label/best display. */
function syncActiveUi(dom: GameDom, handlers: UiHandlers, mode: GameMode) {
  syncBestScore(dom, handlers.getClimbBest(), handlers.getBossRushBest());
  syncModeUi(dom, mode, bestFor(handlers, mode));
}

/** Connect HUD score, mode-isolated top-5 ranking, death screen, and buttons. */
export function wireUiAndRanking(
  loop: EventLoop<Events>,
  dom: GameDom,
  rankingLimit: number,
  handlers: UiHandlers,
) {
  let latestScore = 0;
  let runId = 0;
  let disposed = false;
  syncActiveUi(dom, handlers, handlers.getMode());
  const submitRun = createSubmitRunHandler(
    dom,
    rankingLimit,
    handlers,
    () => latestScore,
    () => runId,
    () => disposed,
  );
  return combineUnsubscribes([
    () => {
      disposed = true;
    },
    loop.on("restart", () => {
      runId++;
      latestScore = 0;
      syncActiveUi(dom, handlers, handlers.getMode());
      syncLivesUi(dom, 0);
    }),
    loop.on("livesUpdated", ({ lives }) => syncLivesUi(dom, lives)),
    loop.on("scoreUpdated", ({ score }) => {
      latestScore = score;
      dom.hudScore.textContent = String(score);
      dom.hudBest.textContent = String(
        Math.max(bestFor(handlers, handlers.getMode()), score),
      );
    }),
    loop.on("playerDied", submitRun),
    ...bindPanelButtons(dom, handlers),
  ]);
}
