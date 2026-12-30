import {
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
      loop.on("restart", () => this.reset(loop)),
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

  /** Anchor camera at the starting tower bottom and broadcast its bounds. */
  private reset(loop: EventLoop<Events>) {
    this.top = 0;
    this.latestPlayerY = startBaselineY - playerBounds.height;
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
