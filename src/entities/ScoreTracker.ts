import { blockHeightPx, startBaselineY } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, GameMode } from "../events/types";

/**
 * Tracks monotonic vertical climbing score (one block higher = +1 score), or
 * cleared boss waves (+1 per bossDefeated) when in Boss Rush mode.
 */
export class ScoreTracker {
  private mode: GameMode = "climb";
  private peakBlock = 0;
  private score = 0;
  private latestFeetY = startBaselineY;
  private alive = true;
  private lastBossTier = -1;

  /** Subscribe to restart, player state, boss clears, score phase, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ mode, fixture }) =>
        this.reset(
          loop,
          mode === "bossRush" && fixture === undefined ? "bossRush" : "climb",
        ),
      ),
      loop.on("playerMoved", ({ y, height }) => {
        this.latestFeetY = y + height;
      }),
      loop.on("playerSettled", ({ y, height }) => {
        this.latestFeetY = y + height;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("bossDefeated", ({ tierIndex }) =>
        this.onBossDefeated(loop, tierIndex),
      ),
      loop.on("score", () => this.updateScore(loop)),
      loop.on("render", () =>
        loop.emit({ type: "renderScore", score: this.score }),
      ),
    ]);
  }

  /** Reset score and peak height for a fresh run in the active mode. */
  private reset(loop: EventLoop<Events>, mode: GameMode) {
    this.mode = mode;
    this.peakBlock = 0;
    this.score = 0;
    this.latestFeetY = startBaselineY;
    this.alive = true;
    this.lastBossTier = -1;
    loop.emit({ type: "scoreUpdated", score: 0 });
  }

  /** Award +1 score per unique cleared wave in Boss Rush mode. */
  private onBossDefeated(loop: EventLoop<Events>, tierIndex: number) {
    if (!this.alive || this.mode !== "bossRush") return;
    if (tierIndex <= this.lastBossTier) return;
    this.lastBossTier = tierIndex;
    this.score++;
    loop.emit({ type: "scoreUpdated", score: this.score });
  }

  /** Advance climbing score only while alive on strictly higher blocks. */
  private updateScore(loop: EventLoop<Events>) {
    if (!this.alive || this.mode === "bossRush") return;
    const currentBlock = Math.floor(
      (startBaselineY - this.latestFeetY) / blockHeightPx,
    );
    if (currentBlock <= this.peakBlock) return;
    this.peakBlock = currentBlock;
    this.score = this.peakBlock;
    loop.emit({ type: "scoreUpdated", score: this.score });
  }
}
