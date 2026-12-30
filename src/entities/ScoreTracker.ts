import { blockHeightPx, startBaselineY } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/**
 * Tracks monotonic vertical climbing score: one block higher = +1 score.
 * Descending or revisiting previously reached blocks never changes score.
 */
export class ScoreTracker {
  private peakBlock = 0;
  private score = 0;
  private latestFeetY = startBaselineY;
  private alive = true;

  /** Subscribe to restart, player state, score phase, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", () => this.reset(loop)),
      loop.on("playerMoved", ({ y, height }) => {
        this.latestFeetY = y + height;
      }),
      loop.on("playerSettled", ({ y, height }) => {
        this.latestFeetY = y + height;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("score", () => this.updateScore(loop)),
      loop.on("render", () =>
        loop.emit({ type: "renderScore", score: this.score }),
      ),
    ]);
  }

  /** Reset score and peak block height for a new run. */
  private reset(loop: EventLoop<Events>) {
    this.peakBlock = 0;
    this.score = 0;
    this.latestFeetY = startBaselineY;
    this.alive = true;
    loop.emit({ type: "scoreUpdated", score: 0 });
  }

  /** Advance score only when the player climbs into a strictly higher block row while alive. */
  private updateScore(loop: EventLoop<Events>) {
    if (!this.alive) return;
    const currentBlock = Math.floor(
      (startBaselineY - this.latestFeetY) / blockHeightPx,
    );
    if (currentBlock > this.peakBlock) {
      this.peakBlock = currentBlock;
      this.score = this.peakBlock;
      loop.emit({ type: "scoreUpdated", score: this.score });
    }
  }
}
