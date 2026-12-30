import {
  blockHeightPx,
  cameraConfig,
  enemyBounds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  playerBounds,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, FixtureMode, Platform } from "../events/types";
import { createFixtureBatch, type GeneratedBatch } from "./FixtureLayouts";
import { createRng } from "./Rng";

// Derived horizontal jump reach from center is ~198 px at 260 px/s and 64 px climb;
// capping center-to-center delta at 140 px keeps every tier comfortably reachable.
const minHorizontalStepPx = 48;
export const maxHorizontalDeltaPx = 140;
const coinFlipThreshold = 0.5;
const bouncyUnlockTier = 2;
const dangerousUnlockTier = 3;
const enemyUnlockTier = 5;
const bouncyChance = 0.18;
const longNormalChance = 0.32;
const dangerousChance = 0.28;
const enemyChance = 0.18;

// Discrete 60 Hz bouncy apex (~198.3 px) + player height (36 px) ≈ 234.3 px,
// leaving clearance under a tier +4 platform bottom (4 × 64 - 14 = 242 px).
export const bouncyClearanceTiers = 4;
// Margin of one full player width on each side keeps edge bounces clear of hazards/enemies.
export const bouncyColumnMarginPx = playerBounds.width;

interface RecentBouncy {
  readonly tierIndex: number;
  readonly x: number;
  readonly width: number;
}

interface Interval {
  readonly start: number;
  readonly end: number;
}

/** Subtract blocked horizontal spans from allowed spans, preserving order. */
function subtractIntervals(
  allowed: readonly Interval[],
  blocked: readonly Interval[],
): Interval[] {
  let result = [...allowed];
  for (const cut of blocked) {
    const next: Interval[] = [];
    for (const span of result) {
      if (cut.end <= span.start || cut.start >= span.end) {
        next.push(span);
        continue;
      }
      if (cut.start > span.start) {
        next.push({ start: span.start, end: cut.start });
      }
      if (cut.end < span.end) {
        next.push({ start: cut.end, end: span.end });
      }
    }
    result = next;
  }
  return result;
}

/**
 * Generate seeded climbing tiers ahead of the rising camera.
 * Every tier guarantees a reachable safe platform (Normal or Bouncy) with
 * horizontal clearance away from optional Dangerous spike platforms, and
 * Bouncy pads never sit underneath Dangerous or enemy-bearing tiers.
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

  /** Re-seed the generator and emit the starting floor plus initial tiers or fixture. */
  private reset(loop: EventLoop<Events>, seed: number, fixture?: FixtureMode) {
    this.rng = createRng(seed);
    this.nextPlatformId = 0;
    this.nextEnemyId = 0;
    this.nextTierIndex = 1;
    this.nextTierY = startBaselineY - blockHeightPx;
    this.prevCenterX = viewport.width / 2;
    this.cameraTop = 0;
    this.fixtureActive = fixture !== undefined;
    this.recentBouncy = [];

    const baseFloor: Platform = {
      id: this.nextPlatformId++,
      x: playableMinX,
      y: startBaselineY,
      width: playableMaxX - playableMinX,
      height: platformDefaults.height,
      kind: "normal",
    };
    const batch = fixture
      ? createFixtureBatch(
          fixture,
          viewport.width / 2,
          this.nextPlatformId++,
          this.nextEnemyId++,
        )
      : this.createUpcomingTiers();
    loop.emit({
      type: "platformsReset",
      platforms: [baseFloor, ...batch.platforms],
    });
    loop.emit({ type: "enemiesReset", enemies: batch.enemies });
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

  /** Fill climbing tiers until generation stays ahead of the spawn horizon. */
  private createUpcomingTiers(): GeneratedBatch {
    const targetTop = this.cameraTop - cameraConfig.spawnAheadPx;
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    while (this.nextTierY > targetTop) {
      const tierIndex = this.nextTierIndex;
      const safe = this.createSafePlatform(tierIndex, this.nextTierY);
      platforms.push(safe);
      const hazard = this.maybeCreateHazard(tierIndex, safe);
      if (hazard) platforms.push(hazard);
      const enemy = this.maybeCreateEnemy(tierIndex, safe);
      if (enemy) enemies.push(enemy);
      if (safe.kind === "bouncy") {
        this.recentBouncy.push({ tierIndex, x: safe.x, width: safe.width });
      }
      this.recentBouncy = this.recentBouncy.filter(
        (b) => b.tierIndex > tierIndex - bouncyClearanceTiers,
      );
      this.nextTierY -= blockHeightPx;
      this.nextTierIndex++;
    }
    return { platforms, enemies };
  }

  /** Return active bouncy pads strictly 1..bouncyClearanceTiers below tierIndex. */
  private activeBouncyBelow(tierIndex: number): RecentBouncy[] {
    return this.recentBouncy.filter((b) => {
      const delta = tierIndex - b.tierIndex;
      return delta >= 1 && delta <= bouncyClearanceTiers;
    });
  }

  /** Return true if a horizontal span overlaps any active bouncy launch column below. */
  private overlapsRecentBouncy(x: number, w: number, tier: number): boolean {
    const margin = bouncyColumnMarginPx;
    return this.activeBouncyBelow(tier).some(
      (b) => x < b.x + b.width + margin && x + w > b.x - margin,
    );
  }

  /** Choose width for a safe platform (varying Normal ledges between standard and long). */
  private pickPlatformWidth(kind: "normal" | "bouncy"): number {
    if (kind === "bouncy") return platformDefaults.bouncyWidth;
    if (this.rng() >= longNormalChance) return platformDefaults.normalWidth;
    const min = platformDefaults.longNormalMinWidth;
    const span = platformDefaults.longNormalMaxWidth - min;
    return Math.round(min + this.rng() * span);
  }

  /** Create one guaranteed reachable safe platform (Normal or Bouncy). */
  private createSafePlatform(tierIndex: number, y: number): Platform {
    const bouncy = tierIndex >= bouncyUnlockTier && this.rng() < bouncyChance;
    const kind = bouncy ? "bouncy" : "normal";
    const width = this.pickPlatformWidth(kind);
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
    const clearance = platformDefaults.hazardClearancePx;
    const allowed: Interval[] = [
      { start: playableMinX, end: safe.x - clearance },
      { start: safe.x + safe.width + clearance, end: playableMaxX },
    ];
    const blocked: Interval[] = this.activeBouncyBelow(tierIndex).map((b) => ({
      start: b.x - bouncyColumnMarginPx,
      end: b.x + b.width + bouncyColumnMarginPx,
    }));
    const slots = subtractIntervals(allowed, blocked).filter(
      (slot) => slot.end - slot.start >= width,
    );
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
      this.overlapsRecentBouncy(safe.x, safe.width, tierIndex) ||
      this.rng() >= enemyChance
    ) {
      return undefined;
    }
    const minX = safe.x;
    const maxX = safe.x + safe.width;
    const spawnSpan = Math.max(0, maxX - minX - enemyBounds.width);
    const direction = this.rng() < coinFlipThreshold ? -1 : 1;
    return {
      id: this.nextEnemyId++,
      x: Math.round(minX + this.rng() * spawnSpan),
      y: safe.y - enemyBounds.height,
      width: enemyBounds.width,
      height: enemyBounds.height,
      vx: direction * enemyBounds.speedPxPerSec,
      minX,
      maxX,
    };
  }

  /** Choose left or right step direction without pinning against either tower wall. */
  private chooseDirection(minCenterX: number, maxCenterX: number): -1 | 1 {
    if (this.prevCenterX - minHorizontalStepPx < minCenterX) return 1;
    if (this.prevCenterX + minHorizontalStepPx > maxCenterX) return -1;
    return this.rng() < coinFlipThreshold ? -1 : 1;
  }
}
