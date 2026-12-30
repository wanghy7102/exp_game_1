import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";
import { localRanking, readLocalRanking } from "../storage/StorageAdapter";
import {
  onClick,
  renderRankingList,
  syncBestScore,
  syncCheckpointUi,
  type GameDom,
  type Screen,
} from "./GameUi";

export interface UiHandlers {
  readonly setScreen: (screen: Screen) => void;
  readonly startRun: () => void;
  readonly continueCheckpoint: () => void;
  readonly togglePause: () => void;
  readonly resume: () => void;
  readonly goTitle: () => void;
  readonly getBest: () => number;
  readonly setBest: (next: number) => void;
}

/** Persist final score, refresh top-5 local ranking, and transition to game over. */
function createSubmitRunHandler(
  dom: GameDom,
  rankingLimit: number,
  handlers: UiHandlers,
  getScore: () => number,
  isDisposed: () => boolean,
) {
  const ranking = localRanking(rankingLimit);
  return () => {
    const finalScore = getScore();
    const priorBest = readLocalRanking(rankingLimit)[0] ?? handlers.getBest();
    const isNewBest = finalScore > priorBest;
    handlers.setBest(Math.max(priorBest, finalScore));
    syncBestScore(dom, handlers.getBest());
    renderRankingList(dom, [finalScore], finalScore, isNewBest);
    void ranking
      .submit(finalScore)
      .then((top) => {
        if (isDisposed()) return;
        handlers.setBest(top[0] ?? handlers.getBest());
        syncBestScore(dom, handlers.getBest());
        renderRankingList(dom, top, finalScore, isNewBest);
      })
      .catch(() => undefined);
    handlers.setScreen("gameover");
  };
}

/** Attach click listeners for title, HUD, pause, and game-over buttons. */
function bindPanelButtons(dom: GameDom, h: UiHandlers) {
  return [
    onClick(dom.playButton, h.startRun),
    onClick(dom.pauseButton, h.togglePause),
    onClick(dom.resumeButton, h.resume),
    onClick(dom.pausedRestartButton, h.startRun),
    onClick(dom.gameoverCheckpointButton, h.continueCheckpoint),
    onClick(dom.gameoverRestartButton, h.startRun),
    onClick(dom.pausedTitleButton, h.goTitle),
    onClick(dom.gameoverTitleButton, h.goTitle),
  ];
}

/** Connect HUD score, persisted top-5 local ranking, death screen, and buttons. */
export function wireUiAndRanking(
  loop: EventLoop<Events>,
  dom: GameDom,
  rankingLimit: number,
  handlers: UiHandlers,
) {
  let latestScore = 0;
  let disposed = false;
  syncBestScore(dom, handlers.getBest());
  const submitRun = createSubmitRunHandler(
    dom,
    rankingLimit,
    handlers,
    () => latestScore,
    () => disposed,
  );
  return combineUnsubscribes([
    () => {
      disposed = true;
    },
    loop.on("restart", ({ startBlock }) => {
      syncBestScore(dom, handlers.getBest());
      syncCheckpointUi(dom, startBlock ?? 0);
    }),
    loop.on("checkpointReached", ({ block }) => syncCheckpointUi(dom, block)),
    loop.on("scoreUpdated", ({ score }) => {
      latestScore = score;
      dom.hudScore.textContent = String(score);
      dom.hudBest.textContent = String(Math.max(handlers.getBest(), score));
    }),
    loop.on("playerDied", submitRun),
    ...bindPanelButtons(dom, handlers),
  ]);
}
