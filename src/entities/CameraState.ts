import { cameraConfig, fixedStepSeconds, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/**
 * Owns vertical camera scrolling state.
 * Auto-scroll starts only after the player completes their first climb/jump,
 * while upward follow tracks higher climbs immediately.
 */
export class CameraState {
  private top = 0;
  private autoScrollActive = false;
  private latestPlayerY = 0;
  private alive = true;

  /** Subscribe to restart, player state, camera, death, and render events. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", () => this.reset(loop)),
      loop.on("playerMoved", ({ y, hasClimbed }) => {
        this.latestPlayerY = y;
        if (hasClimbed) this.autoScrollActive = true;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("camera", () => this.step(loop)),
      loop.on("render", () =>
        loop.emit({
          type: "renderCamera",
          top: this.top,
          autoScrollActive: this.autoScrollActive,
        }),
      ),
    ]);
  }

  /** Anchor camera at the starting tower bottom and broadcast its bounds. */
  private reset(loop: EventLoop<Events>) {
    this.top = 0;
    this.autoScrollActive = false;
    this.latestPlayerY = 0;
    this.alive = true;
    this.emitUpdate(loop);
  }

  /** Advance auto-scroll and raise camera to keep sightline above the player. */
  private step(loop: EventLoop<Events>) {
    if (!this.alive) return;
    if (this.autoScrollActive) {
      this.top -= cameraConfig.baseAutoScrollPxPerSec * fixedStepSeconds;
    }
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
      autoScrollActive: this.autoScrollActive,
    });
  }
}
