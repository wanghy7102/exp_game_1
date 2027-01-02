import { platformDefaults, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type {
  DeathReason,
  Enemy,
  Events,
  ExtraLifePickup,
  Platform,
} from "../events/types";
import { classifyEnemyContact } from "../utils/enemyCollisions";
import { bossBounceSeedSalt, pickBossBounceVelocity } from "./BossBounce";
import {
  classifyFatalReason,
  findRescuePosition,
  overlaps,
  overlapsSurfaceSpikes,
} from "./RescuePosition";
import { createRng } from "./Rng";

type PlayerSnapshot = Events["playerMoved"];

interface RescueOutcome {
  readonly x: number;
  readonly y: number;
  readonly reason: DeathReason;
  readonly livesRemaining: number;
}

interface CollisionOutcome {
  readonly collectedPickups: readonly ExtraLifePickup[];
  readonly deathReason?: DeathReason;
  readonly rescued?: RescueOutcome;
  readonly stompedEnemy?: Enemy;
  readonly underneathEnemies: readonly Enemy[];
  readonly fastFalling: boolean;
  readonly landed?: Platform;
  readonly impactVy: number;
}

const emptyOutcome: CollisionOutcome = {
  collectedPickups: [],
  underneathEnemies: [],
  fastFalling: false,
  impactVy: 0,
};

/** Return true if two axis-aligned rectangular entities overlap. */
function overlapsRect(
  a: PlayerSnapshot,
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return overlaps(a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height);
}

/**
 * Evaluate candidate pickup, hazard, enemy, platform, and camera fall-off contacts centrally.
 * Priority: collect pickups -> rescue (if lives > 0) / die -> stomp -> underneath -> bouncy/normal.
 * While invulnerable, spike and non-stomped enemy hurts are ignored while landings/stomps work.
 */
export class CollisionResolver {
  private player?: PlayerSnapshot;
  private platforms: readonly Platform[] = [];
  private enemies: readonly Enemy[] = [];
  private pickups: readonly ExtraLifePickup[] = [];
  private cameraTop = 0;
  private cameraBottom: number = viewport.height;
  private pending: CollisionOutcome = emptyOutcome;
  private rng = createRng(1 ^ bossBounceSeedSalt);

  /** Subscribe to world snapshots, collide, and resolve phases. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ seed }) => this.reset(seed)),
      loop.on("playerMoved", (snapshot) => {
        this.player = snapshot;
      }),
      loop.on("platformsSnapshot", ({ platforms }) => {
        this.platforms = platforms;
      }),
      loop.on("enemiesSnapshot", ({ enemies }) => {
        this.enemies = enemies;
      }),
      loop.on("pickupsSnapshot", ({ pickups }) => {
        this.pickups = pickups;
      }),
      loop.on("cameraUpdated", ({ top, bottom }) => {
        this.cameraTop = top;
        this.cameraBottom = bottom;
      }),
      loop.on("collide", () => this.detectCollisions()),
      loop.on("resolve", () => this.emitOutcomes(loop)),
    ]);
  }

  /** Clear cached contact state and re-seed boss bounce randomness on restart. */
  private reset(seed: number) {
    this.player = undefined;
    this.platforms = [];
    this.enemies = [];
    this.pickups = [];
    this.cameraTop = 0;
    this.cameraBottom = viewport.height;
    this.pending = emptyOutcome;
    this.rng = createRng(seed ^ bossBounceSeedSalt);
  }

  /** Gather pickup, hazard, enemy, landing, and fall-off candidates from latest snapshots. */
  private detectCollisions() {
    const player = this.player;
    if (!player || !player.alive) {
      this.pending = emptyOutcome;
      return;
    }
    const collectedPickups = this.findCollectedPickups(player);
    const spikeHit = !player.invulnerable && this.hasSpikeOverlap(player);
    const { enemyHit, stompedEnemy, underneathEnemies } =
      this.checkEnemies(player);
    const landed = this.findLandingPlatform(player);
    // Landing snaps feet onto the platform top before the bottom-edge fall check runs.
    const effectiveBottom = landed ? landed.y : player.y + player.height;
    const fatalReason = classifyFatalReason(
      spikeHit,
      enemyHit && !player.invulnerable,
      effectiveBottom > this.cameraBottom,
    );
    const availableLives = player.extraLives + collectedPickups.length;
    const rescued =
      fatalReason && availableLives > 0
        ? this.buildRescue(player, fatalReason, availableLives - 1)
        : undefined;
    this.pending = {
      collectedPickups,
      deathReason: rescued ? undefined : fatalReason,
      rescued,
      stompedEnemy,
      underneathEnemies,
      fastFalling: player.fastFalling,
      landed,
      impactVy: player.vy,
    };
  }

  /** Build a rescue target on the nearest visible safe ledge below the player. */
  private buildRescue(
    player: PlayerSnapshot,
    reason: DeathReason,
    livesRemaining: number,
  ): RescueOutcome {
    const pos = findRescuePosition({
      playerX: player.x,
      playerFeetY: player.y + player.height,
      platforms: this.platforms,
      enemies: this.enemies,
      cameraTop: this.cameraTop,
      cameraBottom: this.cameraBottom,
    });
    return { x: pos.x, y: pos.y, reason, livesRemaining };
  }

  /** Return all Extra-Life Totem pickups overlapping the player hitbox. */
  private findCollectedPickups(player: PlayerSnapshot): ExtraLifePickup[] {
    return this.pickups.filter((pickup) => overlapsRect(player, pickup));
  }

  /** Return true if the player overlaps any Dangerous platform or surface spike patch. */
  private hasSpikeOverlap(player: PlayerSnapshot): boolean {
    return this.platforms.some(
      (platform) =>
        (platform.kind === "dangerous" && overlapsRect(player, platform)) ||
        overlapsSurfaceSpikes(player, platform),
    );
  }

  /** Classify enemy contacts into top stomps, safe underneath hits, and fatal hits. */
  private checkEnemies(player: PlayerSnapshot): {
    enemyHit: boolean;
    stompedEnemy?: Enemy;
    underneathEnemies: Enemy[];
  } {
    const prevBottom = player.prevY + player.height;
    let enemyHit = false;
    let stompedEnemy: Enemy | undefined;
    const underneathEnemies: Enemy[] = [];

    for (const enemy of this.enemies) {
      if (!overlapsRect(player, enemy)) continue;
      const contact = classifyEnemyContact(
        player.vy,
        player.prevY,
        prevBottom,
        enemy,
      );
      if (contact === "stomp") {
        if (!stompedEnemy || enemy.y < stompedEnemy.y) stompedEnemy = enemy;
      } else if (contact === "underneath") {
        underneathEnemies.push(enemy);
      } else {
        enemyHit = true;
      }
    }
    return { enemyHit, stompedEnemy, underneathEnemies };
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
    const out = this.pending;
    let lives = this.player?.extraLives ?? 0;
    for (const p of out.collectedPickups) {
      lives++;
      loop.emit({
        type: "extraLifeCollected",
        pickupId: p.id,
        x: p.x,
        y: p.y,
        lives,
      });
    }
    if (out.rescued)
      return loop.emit({ type: "playerRescued", ...out.rescued });
    if (out.deathReason)
      return loop.emit({ type: "playerDied", reason: out.deathReason });
    if (out.stompedEnemy) return this.emitStomp(loop, out.stompedEnemy);
    if (out.underneathEnemies.length > 0)
      return this.emitUnderneathHits(loop, out.underneathEnemies);
    if (out.landed) this.emitLanding(loop, out.landed);
  }

  /** Emit a top-stomp event with optional boss knockback velocity. */
  private emitStomp(loop: EventLoop<Events>, enemy: Enemy) {
    loop.emit({
      type: "enemyStomped",
      enemyId: enemy.id,
      enemyTop: enemy.y,
      enemyKind: enemy.kind,
      fastFalling: this.pending.fastFalling,
      ...pickBossBounceVelocity(enemy.kind, this.rng),
    });
  }

  /** Emit non-bouncing underneath-hit defeat events for each hit patrol enemy. */
  private emitUnderneathHits(
    loop: EventLoop<Events>,
    enemies: readonly Enemy[],
  ) {
    for (const enemy of enemies) {
      loop.emit({
        type: "enemyStomped",
        enemyId: enemy.id,
        enemyTop: enemy.y,
        enemyKind: enemy.kind,
        fastFalling: false,
        fromBelow: true,
      });
    }
  }

  /** Emit the bouncy launch or normal landing fact event. */
  private emitLanding(loop: EventLoop<Events>, landed: Platform) {
    if (landed.kind === "bouncy") {
      loop.emit({
        type: "playerBounced",
        platformId: landed.id,
        platformTop: landed.y,
      });
      return;
    }
    loop.emit({
      type: "playerLanded",
      platformId: landed.id,
      platformTop: landed.y,
      impactVy: this.pending.impactVy,
    });
  }
}
