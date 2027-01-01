import {
  cameraConfig,
  playerBounds,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, GameMode } from "../events/types";

const bossRushCameraPanPxPerTick = 8;

/**
 * Owns peak-following upward vertical camera state.
 * The camera never auto-scrolls on its own; it rises only when the player
 * climbs above the upper follow threshold and never drops back downward.
 * In Boss Rush mode the camera stays locked to the active arena deck, unlocks
 * while climbing the 4-block ladder, and glides smoothly to each new arena.
 */
export class CameraState {
  private top = 0;
  private latestPlayerY = startBaselineY - playerBounds.height;
  private alive = true;
  private mode: GameMode = "climb";
  private bossRushMinTop = 0;
  private bossRushTargetTop = 0;

  /** Subscribe to restart, player state, arena transitions, camera, death, and render events. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ mode, fixture }) =>
        this.reset(
          loop,
          mode === "bossRush" && fixture === undefined ? "bossRush" : "climb",
        ),
      ),
      loop.on("bossRushArenaUnlocked", ({ arenaY }) => {
        if (this.mode !== "bossRush") return;
        this.bossRushMinTop = Math.min(
          this.bossRushMinTop,
          arenaY - startBaselineY,
        );
      }),
      loop.on("bossRushArenaEntered", ({ arenaY }) => {
        if (this.mode !== "bossRush") return;
        const target = arenaY - startBaselineY;
        this.bossRushTargetTop = target;
        this.bossRushMinTop = Math.min(this.bossRushMinTop, target);
      }),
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

  /** Anchor camera at the starting tower bottom and broadcast bounds. */
  private reset(loop: EventLoop<Events>, mode: GameMode) {
    this.mode = mode;
    this.top = 0;
    this.bossRushMinTop = 0;
    this.bossRushTargetTop = 0;
    this.latestPlayerY = startBaselineY - playerBounds.height;
    this.alive = true;
    this.emitUpdate(loop);
  }

  /** Raise camera in Climb mode or follow/glide to the unlocked Boss Rush arena. */
  private step(loop: EventLoop<Events>) {
    if (!this.alive) return;
    if (this.mode === "bossRush") {
      this.stepBossRushCamera();
      this.emitUpdate(loop);
      return;
    }
    const followTop =
      this.latestPlayerY - viewport.height * cameraConfig.followTopRatio;
    if (followTop < this.top) {
      this.top = followTop;
    }
    this.emitUpdate(loop);
  }

  /** Peak-follow while climbing a Boss Rush ladder, then glide smoothly onto the new deck. */
  private stepBossRushCamera() {
    const followTop = Math.max(
      this.bossRushMinTop,
      this.latestPlayerY - viewport.height * cameraConfig.followTopRatio,
    );
    if (followTop < this.top) {
      this.top = followTop;
    }
    if (this.top > this.bossRushTargetTop) {
      this.top = Math.max(
        this.bossRushTargetTop,
        this.top - bossRushCameraPanPxPerTick,
      );
    }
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
