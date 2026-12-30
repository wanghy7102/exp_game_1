import { enemyBounds, platformDefaults, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, Platform } from "../events/types";

type PlayerSnapshot = Events["playerMoved"];

interface CollisionOutcome {
  readonly spikeHit: boolean;
  readonly enemyHit: boolean;
  readonly stompedEnemy?: Enemy;
  readonly landed?: Platform;
  readonly impactVy: number;
  readonly fellOff: boolean;
}

const emptyOutcome: CollisionOutcome = {
  spikeHit: false,
  enemyHit: false,
  impactVy: 0,
  fellOff: false,
};

/** Test axis-aligned bounding box overlap between two rectangles. */
function overlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/**
 * Evaluate candidate hazard, enemy, platform, and camera fall-off contacts centrally.
 * Priority: spike > non-stomped enemy > stomp > bouncy/normal landing > fall-off.
 */
export class CollisionResolver {
  private player?: PlayerSnapshot;
  private platforms: readonly Platform[] = [];
  private enemies: readonly Enemy[] = [];
  private cameraBottom: number = viewport.height;
  private pending: CollisionOutcome = emptyOutcome;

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
      loop.on("enemiesSnapshot", ({ enemies }) => {
        this.enemies = enemies;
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
    this.enemies = [];
    this.cameraBottom = viewport.height;
    this.pending = emptyOutcome;
  }

  /** Gather hazard, enemy, landing, and fall-off candidates from latest snapshots. */
  private detectCollisions() {
    const player = this.player;
    if (!player || !player.alive) {
      this.pending = emptyOutcome;
      return;
    }
    const spikeHit = this.hasSpikeOverlap(player);
    const { enemyHit, stompedEnemy } = this.checkEnemies(player);
    const landed = this.findLandingPlatform(player);
    // Landing snaps feet onto the platform top before the bottom-edge fall check runs.
    const effectiveBottom = landed ? landed.y : player.y + player.height;
    this.pending = {
      spikeHit,
      enemyHit,
      stompedEnemy,
      landed,
      impactVy: player.vy,
      fellOff: effectiveBottom > this.cameraBottom,
    };
  }

  /** Return true if the player overlaps any always-lethal Dangerous platform. */
  private hasSpikeOverlap(player: PlayerSnapshot): boolean {
    for (const platform of this.platforms) {
      if (platform.kind !== "dangerous") continue;
      if (
        overlaps(
          player.x,
          player.y,
          player.width,
          player.height,
          platform.x,
          platform.y,
          platform.width,
          platform.height,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  /** Classify enemy contacts into descending stomps versus fatal side/bottom hits. */
  private checkEnemies(player: PlayerSnapshot): {
    enemyHit: boolean;
    stompedEnemy?: Enemy;
  } {
    const prevBottom = player.prevY + player.height;
    let enemyHit = false;
    let stompedEnemy: Enemy | undefined;

    for (const enemy of this.enemies) {
      if (
        !overlaps(
          player.x,
          player.y,
          player.width,
          player.height,
          enemy.x,
          enemy.y,
          enemy.width,
          enemy.height,
        )
      ) {
        continue;
      }
      const isTopStomp =
        player.vy > 0 && prevBottom <= enemy.y + enemyBounds.stompTolerancePx;
      // Helmeted enemies deflect regular stomps and require an active fast-fall slam.
      const canDefeat =
        isTopStomp && (enemy.kind !== "helmet" || player.fastFalling);
      if (canDefeat && (!stompedEnemy || enemy.y < stompedEnemy.y)) {
        stompedEnemy = enemy;
      } else {
        enemyHit = true;
      }
    }
    return { enemyHit, stompedEnemy };
  }

  /** Select the highest safe one-way platform intersected while descending. */
  private findLandingPlatform(player: PlayerSnapshot): Platform | undefined {
    if (player.vy < 0) return undefined;
    const prevBottom = player.prevY + player.height;
    const nextBottom = player.y + player.height;
    const playerRight = player.x + player.width;
    let best: Platform | undefined;

    for (const platform of this.platforms) {
      if (platform.kind === "dangerous") continue;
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

  /** Emit deterministic fact events in strict priority order. */
  private emitOutcomes(loop: EventLoop<Events>) {
    const { spikeHit, enemyHit, stompedEnemy, landed, fellOff } = this.pending;
    if (spikeHit) {
      loop.emit({ type: "playerDied", reason: "spike" });
      return;
    }
    if (enemyHit) {
      loop.emit({ type: "playerDied", reason: "enemy" });
      return;
    }
    if (stompedEnemy) {
      loop.emit({
        type: "enemyStomped",
        enemyId: stompedEnemy.id,
        enemyTop: stompedEnemy.y,
        enemyKind: stompedEnemy.kind,
      });
      return;
    }
    if (landed?.kind === "bouncy") {
      loop.emit({
        type: "playerBounced",
        platformId: landed.id,
        platformTop: landed.y,
      });
    } else if (landed) {
      loop.emit({
        type: "playerLanded",
        platformId: landed.id,
        platformTop: landed.y,
        impactVy: this.pending.impactVy,
      });
    }
    if (fellOff) loop.emit({ type: "playerDied", reason: "fall" });
  }
}
