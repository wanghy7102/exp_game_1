import { platformDefaults, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, Platform } from "../events/types";

type PlayerSnapshot = Events["playerMoved"];

interface CollisionOutcome {
  readonly landed?: Platform;
  readonly fellOff: boolean;
}

/**
 * Evaluate candidate platform landings and camera fall-off centrally.
 * Resolves safe platform landing before checking the rising bottom boundary
 * so saving a jump on the bottom edge wins on the same tick.
 */
export class CollisionResolver {
  private player?: PlayerSnapshot;
  private platforms: readonly Platform[] = [];
  private cameraBottom: number = viewport.height;
  private pending: CollisionOutcome = { fellOff: false };

  /** Subscribe to world snapshots, collide, and resolve phases. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", () => this.reset()),
      loop.on("playerMoved", (snapshot) => {
        this.player = snapshot;
      }),
      loop.on("platformsSnapshot", ({ platforms }) => {
        this.platforms = platforms;
      }),
      loop.on("cameraUpdated", ({ bottom }) => {
        this.cameraBottom = bottom;
      }),
      loop.on("collide", () => this.detectCollisions()),
      loop.on("resolve", () => this.emitOutcomes(loop)),
    ]);
  }

  /** Clear cached contact state on run restart. */
  private reset() {
    this.player = undefined;
    this.platforms = [];
    this.cameraBottom = viewport.height;
    this.pending = { fellOff: false };
  }

  /** Gather landing and fall-off candidates from the latest tick snapshots. */
  private detectCollisions() {
    const player = this.player;
    if (!player || !player.alive) {
      this.pending = { fellOff: false };
      return;
    }
    const landed = this.findLandingPlatform(player);
    // Landing snaps feet back onto the platform top before the fall check runs.
    const effectiveBottom = landed ? landed.y : player.y + player.height;
    this.pending = {
      landed,
      fellOff: effectiveBottom > this.cameraBottom,
    };
  }

  /** Select the highest one-way platform intersected while descending. */
  private findLandingPlatform(player: PlayerSnapshot): Platform | undefined {
    if (player.vy < 0) return undefined;
    const prevBottom = player.prevY + player.height;
    const nextBottom = player.y + player.height;
    const playerRight = player.x + player.width;
    let best: Platform | undefined;

    for (const platform of this.platforms) {
      const overlapsX =
        playerRight > platform.x && player.x < platform.x + platform.width;
      const crossedTop =
        prevBottom <= platform.y + platformDefaults.landingTolerancePx &&
        nextBottom >= platform.y;
      if (overlapsX && crossedTop && (!best || platform.y < best.y)) {
        best = platform;
      }
    }
    return best;
  }

  /** Emit deterministic fact events in priority order. */
  private emitOutcomes(loop: EventLoop<Events>) {
    const { landed, fellOff } = this.pending;
    if (landed) {
      loop.emit({
        type: "playerLanded",
        platformId: landed.id,
        platformTop: landed.y,
      });
    }
    if (fellOff) {
      loop.emit({ type: "playerDied", reason: "fall" });
    }
  }
}
