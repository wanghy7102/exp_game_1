import {
  blockHeightPx,
  checkpointIntervalBlocks,
  startBaselineY,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/**
 * Tracks monotonic vertical climbing score (one block higher = +1 score)
 * and emits checkpointReached at every 100-block milestone.
 */
export class ScoreTracker {
  private peakBlock = 0;
  private checkpointBlock = 0;
  private score = 0;
  private latestFeetY = startBaselineY;
  private alive = true;

  /** Subscribe to restart, player state, score phase, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ startBlock }) => this.reset(loop, startBlock ?? 0)),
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

  /** Reset score, peak height, and checkpoint state for a new run or respawn. */
  private reset(loop: EventLoop<Events>, startBlock: number) {
    this.peakBlock = startBlock;
    this.score = startBlock;
    this.checkpointBlock =
      Math.floor(startBlock / checkpointIntervalBlocks) *
      checkpointIntervalBlocks;
    this.latestFeetY = startBaselineY - startBlock * blockHeightPx;
    this.alive = true;
    loop.emit({ type: "scoreUpdated", score: startBlock });
  }

  /** Advance score and emit checkpointReached only while alive on strictly higher blocks. */
  private updateScore(loop: EventLoop<Events>) {
    if (!this.alive) return;
    const currentBlock = Math.floor(
      (startBaselineY - this.latestFeetY) / blockHeightPx,
    );
    if (currentBlock <= this.peakBlock) return;
    this.peakBlock = currentBlock;
    this.score = this.peakBlock;
    loop.emit({ type: "scoreUpdated", score: this.score });
    const reachedCheckpoint =
      Math.floor(this.peakBlock / checkpointIntervalBlocks) *
      checkpointIntervalBlocks;
    if (reachedCheckpoint > this.checkpointBlock) {
      this.checkpointBlock = reachedCheckpoint;
      loop.emit({
        type: "checkpointReached",
        block: reachedCheckpoint,
        y: startBaselineY - reachedCheckpoint * blockHeightPx,
      });
    }
  }
}
