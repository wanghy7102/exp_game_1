import {
  cameraConfig,
  fixedStepSeconds,
  playerBounds,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/**
 * Owns vertical camera scrolling state.
 * Auto-scroll starts after the first jump and ramps smoothly with block score
 * from baseAutoScrollPxPerSec up to maxAutoScrollPxPerSec.
 */
export class CameraState {
  private top = 0;
  private autoScrollActive = false;
  private latestPlayerY = startBaselineY - playerBounds.height;
  private score = 0;
  private alive = true;

  /** Subscribe to restart, player state, score, camera, death, and render events. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", () => this.reset(loop)),
      loop.on("playerMoved", ({ y, hasClimbed }) => {
        this.latestPlayerY = y;
        if (hasClimbed) this.autoScrollActive = true;
      }),
      loop.on("scoreUpdated", ({ score }) => {
        this.score = score;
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
    this.latestPlayerY = startBaselineY - playerBounds.height;
    this.score = 0;
    this.alive = true;
    this.emitUpdate(loop);
  }

  /** Advance auto-scroll with altitude ramp and preserve upper sightline. */
  private step(loop: EventLoop<Events>) {
    if (!this.alive) return;
    if (this.autoScrollActive) {
      const ramp = Math.min(1, this.score / cameraConfig.scrollRampBlocks);
      const speed =
        cameraConfig.baseAutoScrollPxPerSec +
        ramp *
          (cameraConfig.maxAutoScrollPxPerSec -
            cameraConfig.baseAutoScrollPxPerSec);
      this.top -= speed * fixedStepSeconds;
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
