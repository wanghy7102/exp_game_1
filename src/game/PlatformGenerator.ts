import {
  blockHeightPx,
  cameraConfig,
  extraLifeIntervalBlocks,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type {
  Enemy,
  Events,
  ExtraLifePickup,
  FixtureMode,
  Platform,
} from "../events/types";
import {
  createBossFixtureUnlock,
  createFixtureBatch,
  type GeneratedBatch,
} from "./FixtureLayouts";
import {
  createBigBoss,
  createEnemyOnHost,
  createExtraLifePickup,
  createFullWidthFloor,
  createHazardInSlot,
  createReachableSafePlatform,
} from "./GeneratorEntities";
import {
  bossApproachClearanceTiers,
  bouncyClearanceTiers,
  bouncyColumnMarginPx,
  enemyClearanceTiers,
  findHazardSlots,
  minEnemyTierSpacing,
  overlapsRecentBouncy,
  pruneSpans,
  rollSafePlatformKind,
  type TierSpan,
} from "./GeneratorIntervals";
import { createRng } from "./Rng";

export {
  bossApproachClearanceTiers,
  bouncyClearanceTiers,
  bouncyColumnMarginPx,
};

// Discrete 60 Hz jump reach from center is ~185 px (bouncy) / ~189 px (normal) from rest
// (~208 px running); capping center-to-center delta at 140 px keeps every tier reachable.
const minHorizontalStepPx = 48;
export const maxHorizontalDeltaPx = 140;
const coinFlipThreshold = 0.5;
const dangerousUnlockTier = 3;
const enemyUnlockTier = 5;
const dangerousChance = 0.28;
const enemyChance = 0.18;

/**
 * Generate seeded climbing tiers ahead of the rising camera with jump-corridor,
 * ceiling, bouncy, and enemy clearances. Every 100 blocks spawns a full-width Boss
 * Arena deck that pauses upward generation until its splitting boss wave is cleared.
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
  private activeBossTier: number | null = null;
  private prevSafe: Platform = createFullWidthFloor(0, startBaselineY);
  private prevPrevSafe?: Platform;
  private recentBouncy: TierSpan[] = [];
  private recentEnemies: TierSpan[] = [];
  private lastEnemyTier = -minEnemyTierSpacing;

  /** Subscribe to restart, camera updates, spawn phases, and boss victory. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ seed, fixture }) =>
        this.reset(loop, seed, fixture),
      ),
      loop.on("cameraUpdated", ({ top }) => {
        this.cameraTop = top;
      }),
      loop.on("spawn", () => this.spawnAhead(loop)),
      loop.on("bossDefeated", ({ tierIndex, y }) =>
        this.onBossDefeated(loop, tierIndex, y),
      ),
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
    this.activeBossTier = fixture === "boss" ? 1 : null;
    this.prevSafe = createFullWidthFloor(0, startBaselineY);
    this.prevPrevSafe = undefined;
    this.recentBouncy = [];
    this.recentEnemies = [];
    this.lastEnemyTier = -minEnemyTierSpacing;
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

  /** Unlock the Extra-Life Star and drop newly generated platforms after a boss clear. */
  private onBossDefeated(
    loop: EventLoop<Events>,
    tierIndex: number,
    deckY: number,
  ) {
    if (this.activeBossTier !== tierIndex) return;
    this.activeBossTier = null;
    loop.emit({
      type: "pickupsAdded",
      pickups: [createExtraLifePickup(this.nextPickupId++, deckY)],
    });
    const batch = this.fixtureActive
      ? createBossFixtureUnlock((step, y) =>
          this.createSafePlatform(step, y, "normal"),
        )
      : this.createUpcomingTiers();
    this.emitBatch(loop, batch, true);
  }

  /** Emit newly generated platforms/enemies/pickups and optional drop animation. */
  private emitBatch(
    loop: EventLoop<Events>,
    batch: GeneratedBatch,
    animateDrop: boolean,
  ) {
    if (batch.platforms.length > 0) {
      loop.emit({ type: "platformsAdded", platforms: batch.platforms });
      if (animateDrop) {
        loop.emit({
          type: "platformsDropped",
          platformIds: batch.platforms.map((p) => p.id),
        });
      }
    }
    if (batch.enemies.length > 0) {
      loop.emit({ type: "enemiesAdded", enemies: batch.enemies });
    }
    if (batch.pickups.length > 0) {
      loop.emit({ type: "pickupsAdded", pickups: batch.pickups });
    }
  }

  /** Generate and emit any tiers needed above the current camera top. */
  private spawnAhead(loop: EventLoop<Events>) {
    if (this.fixtureActive || this.activeBossTier !== null) return;
    this.emitBatch(loop, this.createUpcomingTiers(), false);
  }

  /** Generate one climbing tier with fairness spacing for hazards, bouncy pads, and enemies. */
  private generateNextTier(): GeneratedBatch {
    const tierIndex = this.nextTierIndex;
    const isBossDeck =
      tierIndex > 0 && tierIndex % extraLifeIntervalBlocks === 0;
    const safe = isBossDeck
      ? this.createBossDeck(this.nextTierY)
      : this.createSafePlatform(tierIndex, this.nextTierY);
    const platforms: Platform[] = [safe];
    const enemies: Enemy[] = [];
    if (isBossDeck) {
      enemies.push(
        createBigBoss(this.nextEnemyId++, this.nextTierY, tierIndex),
      );
      this.activeBossTier = tierIndex;
    } else {
      const enemy = this.maybeCreateEnemy(tierIndex, safe);
      if (enemy) {
        enemies.push(enemy);
        this.recentEnemies.push({ tierIndex, x: safe.x, width: safe.width });
        this.lastEnemyTier = tierIndex;
      }
      const hazard = this.maybeCreateHazard(
        tierIndex,
        safe,
        enemy !== undefined,
      );
      if (hazard) platforms.push(hazard);
    }
    this.advanceTierHistory(tierIndex, safe);
    return { platforms, enemies, pickups: [] };
  }

  /** Record safe/bouncy/enemy history and advance vertical tier cursors. */
  private advanceTierHistory(tierIndex: number, safe: Platform) {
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
  }

  /** Create a full-width safe Normal deck for a boss arena. */
  private createBossDeck(y: number): Platform {
    this.prevCenterX = viewport.width / 2;
    return createFullWidthFloor(this.nextPlatformId++, y);
  }

  /** Fill climbing tiers until the spawn horizon is reached or a boss arena pauses generation. */
  private createUpcomingTiers(): GeneratedBatch {
    const targetTop = this.cameraTop - cameraConfig.spawnAheadPx;
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    const pickups: ExtraLifePickup[] = [];
    while (this.nextTierY > targetTop && this.activeBossTier === null) {
      const tier = this.generateNextTier();
      platforms.push(...tier.platforms);
      enemies.push(...tier.enemies);
      pickups.push(...tier.pickups);
    }
    return { platforms, enemies, pickups };
  }

  /** Create one guaranteed reachable safe platform (Bouncy or Normal). */
  private createSafePlatform(
    tierIndex: number,
    y: number,
    forcedKind?: "normal" | "bouncy",
  ): Platform {
    const kind = rollSafePlatformKind(tierIndex, this.rng, forcedKind);
    const { platform, centerX } = createReachableSafePlatform(
      this.nextPlatformId++,
      y,
      kind,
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
    return slot
      ? createHazardInSlot(this.nextPlatformId++, safe.y, slot, this.rng)
      : undefined;
  }

  /** Optionally spawn a patrol enemy clear of bouncy pads and adjacent enemies. */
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
    return createEnemyOnHost(this.nextEnemyId++, safe, direction, this.rng);
  }
}
