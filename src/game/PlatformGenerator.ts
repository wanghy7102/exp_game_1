import {
  blockHeightPx,
  cameraConfig,
  enemyBounds,
  extraLifeIntervalBlocks,
  platformDefaults,
  playableMaxX,
  playableMinX,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type {
  Enemy,
  EnemyKind,
  Events,
  ExtraLifePickup,
  FixtureMode,
  Platform,
} from "../events/types";
import { createFixtureBatch, type GeneratedBatch } from "./FixtureLayouts";
import {
  bouncyClearanceTiers,
  bouncyColumnMarginPx,
  createExtraLifePickup,
  createFullWidthFloor,
  findHazardSlots,
  overlapsRecentBouncy,
  pickSafePlatformWidth,
  type RecentBouncy,
} from "./GeneratorIntervals";
import { createRng } from "./Rng";

export { bouncyClearanceTiers, bouncyColumnMarginPx };

// Derived horizontal jump reach from center is ~198 px at 260 px/s and 64 px climb;
// capping center-to-center delta at 140 px keeps every tier comfortably reachable.
const minHorizontalStepPx = 48;
export const maxHorizontalDeltaPx = 140;
const coinFlipThreshold = 0.5;
const bouncyUnlockTier = 2;
const dangerousUnlockTier = 3;
const enemyUnlockTier = 5;
const bouncyChance = 0.18;
const dangerousChance = 0.28;
const enemyChance = 0.18;
const helmetEnemyUnlockTier = 10;
const helmetEnemyChance = 0.25;

/**
 * Generate seeded climbing tiers ahead of the rising camera.
 * Every tier guarantees a reachable safe platform (Normal, Bouncy, or full-width
 * Normal deck holding a floating Extra-Life Totem pickup every 100 blocks).
 */
export class PlatformGenerator {
  private rng = createRng(1);
  private nextPlatformId = 0;
  private nextEnemyId = 0;
  private nextPickupId = 0;
  private nextTierIndex = 0;
  private nextTierY = startBaselineY;
  private prevCenterX = viewport.width / 2;
  private cameraTop = 0;
  private fixtureActive = false;
  private recentBouncy: RecentBouncy[] = [];

  /** Subscribe to restart, camera updates, and spawn phases. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ seed, fixture }) =>
        this.reset(loop, seed, fixture),
      ),
      loop.on("cameraUpdated", ({ top }) => {
        this.cameraTop = top;
      }),
      loop.on("spawn", () => this.spawnAhead(loop)),
    ]);
  }

  /** Re-seed the generator and emit the starting floor plus upcoming tiers. */
  private reset(
    loop: EventLoop<Events>,
    seed: number,
    fixture: FixtureMode | undefined,
  ) {
    this.rng = createRng(seed);
    this.nextPlatformId = 0;
    this.nextEnemyId = 0;
    this.nextPickupId = 0;
    this.nextTierIndex = 1;
    this.nextTierY = startBaselineY - blockHeightPx;
    this.prevCenterX = viewport.width / 2;
    this.cameraTop = 0;
    this.fixtureActive = fixture !== undefined;
    this.recentBouncy = [];

    const initial = this.buildInitialBatch(fixture);
    loop.emit({ type: "platformsReset", platforms: initial.platforms });
    loop.emit({ type: "enemiesReset", enemies: initial.enemies });
    loop.emit({ type: "pickupsReset", pickups: initial.pickups });
  }

  /** Build either a gated browser-test fixture or the seeded starting batch. */
  private buildInitialBatch(fixture: FixtureMode | undefined): GeneratedBatch {
    const baseFloor = createFullWidthFloor(
      this.nextPlatformId++,
      startBaselineY,
    );
    const batch = fixture
      ? createFixtureBatch(
          fixture,
          viewport.width / 2,
          this.nextPlatformId++,
          this.nextEnemyId++,
          this.nextPickupId++,
        )
      : this.createUpcomingTiers();
    return {
      platforms: [baseFloor, ...batch.platforms],
      enemies: batch.enemies,
      pickups: batch.pickups,
    };
  }

  /** Generate and emit any tiers needed above the current camera top. */
  private spawnAhead(loop: EventLoop<Events>) {
    if (this.fixtureActive) return;
    const batch = this.createUpcomingTiers();
    if (batch.platforms.length > 0) {
      loop.emit({ type: "platformsAdded", platforms: batch.platforms });
    }
    if (batch.enemies.length > 0) {
      loop.emit({ type: "enemiesAdded", enemies: batch.enemies });
    }
    if (batch.pickups.length > 0) {
      loop.emit({ type: "pickupsAdded", pickups: batch.pickups });
    }
  }

  /** Generate one climbing tier and advance internal cursors. */
  private generateNextTier(): GeneratedBatch {
    const tierIndex = this.nextTierIndex;
    const isTotemDeck =
      tierIndex > 0 && tierIndex % extraLifeIntervalBlocks === 0;
    const safe = isTotemDeck
      ? this.createTotemDeck(this.nextTierY)
      : this.createSafePlatform(tierIndex, this.nextTierY);
    const platforms: Platform[] = [safe];
    const enemies: Enemy[] = [];
    const pickups: ExtraLifePickup[] = [];
    if (isTotemDeck) {
      pickups.push(createExtraLifePickup(this.nextPickupId++, this.nextTierY));
    } else {
      const hazard = this.maybeCreateHazard(tierIndex, safe);
      if (hazard) platforms.push(hazard);
      const enemy = this.maybeCreateEnemy(tierIndex, safe);
      if (enemy) enemies.push(enemy);
    }
    if (safe.kind === "bouncy") {
      this.recentBouncy.push({ tierIndex, x: safe.x, width: safe.width });
    }
    this.recentBouncy = this.recentBouncy.filter(
      (b) => b.tierIndex > tierIndex - bouncyClearanceTiers,
    );
    this.nextTierY -= blockHeightPx;
    this.nextTierIndex++;
    return { platforms, enemies, pickups };
  }

  /** Create a full-width safe Normal deck for a 100-block Extra-Life Totem. */
  private createTotemDeck(y: number): Platform {
    this.prevCenterX = viewport.width / 2;
    return createFullWidthFloor(this.nextPlatformId++, y);
  }

  /** Fill climbing tiers until generation stays ahead of the spawn horizon. */
  private createUpcomingTiers(): GeneratedBatch {
    const targetTop = this.cameraTop - cameraConfig.spawnAheadPx;
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    const pickups: ExtraLifePickup[] = [];
    while (this.nextTierY > targetTop) {
      const tier = this.generateNextTier();
      platforms.push(...tier.platforms);
      enemies.push(...tier.enemies);
      pickups.push(...tier.pickups);
    }
    return { platforms, enemies, pickups };
  }

  /** Create one guaranteed reachable safe platform (Bouncy or Normal). */
  private createSafePlatform(tierIndex: number, y: number): Platform {
    const bouncy = tierIndex >= bouncyUnlockTier && this.rng() < bouncyChance;
    const kind = bouncy ? "bouncy" : "normal";
    const width = pickSafePlatformWidth(kind, this.rng);
    const halfWidth = width / 2;
    const minCenterX = playableMinX + halfWidth;
    const maxCenterX = playableMaxX - halfWidth;
    const direction = this.chooseDirection(minCenterX, maxCenterX);
    const span = maxHorizontalDeltaPx - minHorizontalStepPx;
    const step = minHorizontalStepPx + this.rng() * span;
    const centerX = Math.max(
      minCenterX,
      Math.min(maxCenterX, this.prevCenterX + direction * step),
    );
    this.prevCenterX = centerX;
    return {
      id: this.nextPlatformId++,
      x: Math.round(centerX - halfWidth),
      y,
      width,
      height: platformDefaults.height,
      kind,
    };
  }

  /** Optionally place a Dangerous spike platform clear of safe routes and bouncy columns. */
  private maybeCreateHazard(
    tierIndex: number,
    safe: Platform,
  ): Platform | undefined {
    if (tierIndex < dangerousUnlockTier || this.rng() >= dangerousChance) {
      return undefined;
    }
    const width = platformDefaults.dangerousWidth;
    const slots = findHazardSlots(safe, this.recentBouncy, tierIndex);
    if (slots.length === 0) return undefined;
    const slot = slots[Math.floor(this.rng() * slots.length)];
    if (!slot) return undefined;
    const x = Math.round(
      slot.start + this.rng() * (slot.end - slot.start - width),
    );
    return {
      id: this.nextPlatformId++,
      x,
      y: safe.y,
      width,
      height: platformDefaults.height,
      kind: "dangerous",
    };
  }

  /** Optionally spawn a patrol enemy strictly on a safe Normal host clear of bouncy pads. */
  private maybeCreateEnemy(
    tierIndex: number,
    safe: Platform,
  ): Enemy | undefined {
    if (
      tierIndex < enemyUnlockTier ||
      safe.kind !== "normal" ||
      overlapsRecentBouncy(this.recentBouncy, safe.x, safe.width, tierIndex) ||
      this.rng() >= enemyChance
    ) {
      return undefined;
    }
    const minX = safe.x;
    const maxX = safe.x + safe.width;
    const spawnSpan = Math.max(0, maxX - minX - enemyBounds.width);
    const direction = this.rng() < coinFlipThreshold ? -1 : 1;
    const kind: EnemyKind =
      tierIndex >= helmetEnemyUnlockTier && this.rng() < helmetEnemyChance
        ? "helmet"
        : "patrol";
    return {
      id: this.nextEnemyId++,
      x: Math.round(minX + this.rng() * spawnSpan),
      y: safe.y - enemyBounds.height,
      width: enemyBounds.width,
      height: enemyBounds.height,
      vx: direction * enemyBounds.speedPxPerSec,
      minX,
      maxX,
      kind,
    };
  }

  /** Choose left or right step direction without pinning against either tower wall. */
  private chooseDirection(minCenterX: number, maxCenterX: number): -1 | 1 {
    if (this.prevCenterX - minHorizontalStepPx < minCenterX) return 1;
    if (this.prevCenterX + minHorizontalStepPx > maxCenterX) return -1;
    return this.rng() < coinFlipThreshold ? -1 : 1;
  }
}
