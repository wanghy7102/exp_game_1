import {
  blockHeightPx,
  cameraConfig,
  playerBounds,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/**
 * Owns peak-following upward vertical camera state.
 * The camera never auto-scrolls on its own; it rises only when the player
 * climbs above the upper follow threshold and never drops back downward.
 */
export class CameraState {
  private top = 0;
  private latestPlayerY = startBaselineY - playerBounds.height;
  private alive = true;

  /** Subscribe to restart, player state, camera, death, and render events. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ startBlock }) => this.reset(loop, startBlock ?? 0)),
      loop.on("playerMoved", ({ y }) => {
        this.latestPlayerY = y;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("camera", () => this.step(loop)),
      loop.on("render", () =>
        loop.emit({ type: "renderCamera", top: this.top }),
      ),
    ]);
  }

  /** Anchor camera at the starting tower bottom or checkpoint floor and broadcast bounds. */
  private reset(loop: EventLoop<Events>, startBlock: number) {
    this.top = startBlock === 0 ? 0 : -startBlock * blockHeightPx;
    this.latestPlayerY =
      startBaselineY - startBlock * blockHeightPx - playerBounds.height;
    this.alive = true;
    this.emitUpdate(loop);
  }

  /** Raise camera only when the player climbs above the upper follow threshold. */
  private step(loop: EventLoop<Events>) {
    if (!this.alive) return;
    const followTop =
      this.latestPlayerY - viewport.height * cameraConfig.followTopRatio;
    if (followTop < this.top) {
      this.top = followTop;
    }
    this.emitUpdate(loop);
  }

  /** Broadcast updated camera world bounds. */
  private emitUpdate(loop: EventLoop<Events>) {
    loop.emit({
      type: "cameraUpdated",
      top: this.top,
      bottom: this.top + viewport.height,
    });
  }
}
