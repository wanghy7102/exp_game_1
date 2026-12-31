import {
  blockHeightPx,
  cameraConfig,
  checkpointIntervalBlocks,
  platformDefaults,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type {
  Enemy,
  EnemyKind,
  Events,
  FixtureMode,
  Platform,
} from "../events/types";
import { createFixtureBatch, type GeneratedBatch } from "./FixtureLayouts";
import {
  bouncyClearanceTiers,
  createEnemyOnHost,
  createFullWidthFloor,
  createHazardInSlot,
  createReachableSafePlatform,
  enemyClearanceTiers,
  findHazardSlots,
  minEnemyTierSpacing,
  overlapsRecentBouncy,
  pruneSpans,
  type TierSpan,
} from "./GeneratorIntervals";
import { createRng } from "./Rng";

// Discrete 60 Hz jump reach from center is ~185 px (bouncy) / ~189 px (normal) from rest
// (~208 px running); capping center-to-center delta at 140 px keeps every tier reachable.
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
const helmetEnemyChance = 0.35;

/**
 * Generate seeded climbing tiers ahead of the rising camera.
 * Guarantees a reachable safe route (Normal, Bouncy, or full-width Checkpoint
 * every 100 blocks) with jump-corridor, ceiling, bouncy, and enemy clearances.
 */
export class PlatformGenerator {
  private rng = createRng(1);
  private nextPlatformId = 0;
  private nextEnemyId = 0;
  private nextTierIndex = 0;
  private nextTierY = startBaselineY;
  private prevCenterX = viewport.width / 2;
  private cameraTop = 0;
  private fixtureActive = false;
  private prevSafe: Platform = createFullWidthFloor(
    0,
    startBaselineY,
    "normal",
  );
  private prevPrevSafe?: Platform;
  private recentBouncy: TierSpan[] = [];
  private recentEnemies: TierSpan[] = [];
  private lastEnemyTier = -minEnemyTierSpacing;

  /** Subscribe to restart, camera updates, and spawn phases. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ seed, fixture, startBlock }) =>
        this.reset(loop, seed, fixture, startBlock ?? 0),
      ),
      loop.on("cameraUpdated", ({ top }) => {
        this.cameraTop = top;
      }),
      loop.on("spawn", () => this.spawnAhead(loop)),
    ]);
  }

  /** Re-seed the generator and emit the starting floor (or checkpoint/fixture) plus upcoming tiers. */
  private reset(
    loop: EventLoop<Events>,
    seed: number,
    fixture: FixtureMode | undefined,
    startBlock: number,
  ) {
    this.rng = createRng(seed);
    this.nextPlatformId = 0;
    this.nextEnemyId = 0;
    this.nextTierIndex = 1;
    this.nextTierY = startBaselineY - blockHeightPx;
    this.prevCenterX = viewport.width / 2;
    this.cameraTop = 0;
    this.fixtureActive = fixture !== undefined;
    this.prevSafe = createFullWidthFloor(0, startBaselineY, "normal");
    this.prevPrevSafe = undefined;
    this.recentBouncy = [];
    this.recentEnemies = [];
    this.lastEnemyTier = -minEnemyTierSpacing;

    const initial = this.buildInitialBatch(fixture, startBlock);
    loop.emit({ type: "platformsReset", platforms: initial.platforms });
    loop.emit({ type: "enemiesReset", enemies: initial.enemies });
  }

  /** Build either the gated browser-test fixture or the seeded starting/checkpoint batch. */
  private buildInitialBatch(
    fixture: FixtureMode | undefined,
    startBlock: number,
  ): GeneratedBatch {
    if (fixture) {
      const batch = createFixtureBatch(
        fixture,
        viewport.width / 2,
        this.nextPlatformId++,
        this.nextEnemyId++,
      );
      const base = createFullWidthFloor(
        this.nextPlatformId++,
        startBaselineY,
        "normal",
      );
      return { platforms: [base, ...batch.platforms], enemies: batch.enemies };
    }
    const floor = this.advanceToStartBlock(startBlock);
    const batch = this.createUpcomingTiers();
    return { platforms: [floor, ...batch.platforms], enemies: batch.enemies };
  }

  /** Deterministically fast-forward PRNG and fairness history to startBlock. */
  private advanceToStartBlock(startBlock: number): Platform {
    if (startBlock <= 0) {
      return createFullWidthFloor(
        this.nextPlatformId++,
        startBaselineY,
        "normal",
      );
    }
    // Reserve id 0 for the base floor so platform IDs match a continuous run from block 0.
    this.nextPlatformId = 1;
    let startFloor: Platform | undefined;
    while (this.nextTierIndex <= startBlock) {
      const batch = this.generateNextTier();
      if (this.nextTierIndex - 1 === startBlock)
        startFloor = batch.platforms[0];
    }
    this.cameraTop = -startBlock * blockHeightPx;
    return (
      startFloor ??
      createFullWidthFloor(
        this.nextPlatformId++,
        startBaselineY - startBlock * blockHeightPx,
        "checkpoint",
      )
    );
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
  }

  /** Generate one climbing tier with fairness spacing for hazards, bouncy pads, and enemies. */
  private generateNextTier(): GeneratedBatch {
    const tierIndex = this.nextTierIndex;
    const safe = this.createSafePlatform(tierIndex, this.nextTierY);
    const platforms: Platform[] = [safe];
    const enemies: Enemy[] = [];
    const enemy = this.maybeCreateEnemy(tierIndex, safe);
    if (enemy) {
      enemies.push(enemy);
      this.recentEnemies.push({ tierIndex, x: safe.x, width: safe.width });
      this.lastEnemyTier = tierIndex;
    }
    const hazard = this.maybeCreateHazard(tierIndex, safe, enemy !== undefined);
    if (hazard) platforms.push(hazard);
    if (safe.kind === "bouncy") {
      this.recentBouncy.push({ tierIndex, x: safe.x, width: safe.width });
    }
    this.recentBouncy = pruneSpans(
      this.recentBouncy,
      tierIndex,
      bouncyClearanceTiers,
    );
    this.recentEnemies = pruneSpans(
      this.recentEnemies,
      tierIndex,
      enemyClearanceTiers,
    );
    this.prevPrevSafe = this.prevSafe;
    this.prevSafe = safe;
    this.nextTierY -= blockHeightPx;
    this.nextTierIndex++;
    return { platforms, enemies };
  }

  /** Fill climbing tiers until generation stays ahead of the spawn horizon. */
  private createUpcomingTiers(): GeneratedBatch {
    const targetTop = this.cameraTop - cameraConfig.spawnAheadPx;
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    while (this.nextTierY > targetTop) {
      const tier = this.generateNextTier();
      platforms.push(...tier.platforms);
      enemies.push(...tier.enemies);
    }
    return { platforms, enemies };
  }

  /** Create one guaranteed reachable safe platform (Checkpoint, Bouncy, or Normal). */
  private createSafePlatform(tierIndex: number, y: number): Platform {
    if (tierIndex > 0 && tierIndex % checkpointIntervalBlocks === 0) {
      this.prevCenterX = viewport.width / 2;
      return createFullWidthFloor(this.nextPlatformId++, y, "checkpoint");
    }
    const bouncy = tierIndex >= bouncyUnlockTier && this.rng() < bouncyChance;
    const { platform, centerX } = createReachableSafePlatform(
      this.nextPlatformId++,
      y,
      bouncy ? "bouncy" : "normal",
      this.prevCenterX,
      minHorizontalStepPx,
      maxHorizontalDeltaPx,
      this.rng,
    );
    this.prevCenterX = centerX;
    return platform;
  }

  /** Optionally place a Dangerous spike clear of corridors, ceilings, bouncy pads, and enemies. */
  private maybeCreateHazard(
    tierIndex: number,
    safe: Platform,
    hasEnemy: boolean,
  ): Platform | undefined {
    const skip =
      hasEnemy ||
      safe.kind !== "normal" ||
      tierIndex < dangerousUnlockTier ||
      this.rng() >= dangerousChance;
    if (skip) return undefined;
    const slots = findHazardSlots({
      safe,
      prevSafe: this.prevSafe,
      prevPrevSafe: this.prevPrevSafe,
      pads: this.recentBouncy,
      enemies: this.recentEnemies,
      tierIndex,
    });
    if (slots.length === 0) return undefined;
    const slot = slots[Math.floor(this.rng() * slots.length)];
    if (!slot) return undefined;
    return createHazardInSlot(this.nextPlatformId++, safe.y, slot, this.rng);
  }

  /** Optionally spawn a patrol or wide-ledge helmet enemy clear of bouncy pads and adjacent enemies. */
  private maybeCreateEnemy(
    tierIndex: number,
    safe: Platform,
  ): Enemy | undefined {
    const blocked =
      tierIndex < enemyUnlockTier ||
      safe.kind !== "normal" ||
      tierIndex - this.lastEnemyTier < minEnemyTierSpacing ||
      overlapsRecentBouncy(this.recentBouncy, safe.x, safe.width, tierIndex) ||
      this.rng() >= enemyChance;
    if (blocked) return undefined;
    const direction = this.rng() < coinFlipThreshold ? -1 : 1;
    const canBeHelmet =
      tierIndex >= helmetEnemyUnlockTier &&
      safe.width >= platformDefaults.longNormalMinWidth;
    const kind: EnemyKind =
      canBeHelmet && this.rng() < helmetEnemyChance ? "helmet" : "patrol";
    return createEnemyOnHost(
      this.nextEnemyId++,
      safe,
      kind,
      direction,
      this.rng,
    );
  }
}
