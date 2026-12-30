import {
  blockHeightPx,
  cameraConfig,
  enemyBounds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, FixtureMode, Platform } from "../events/types";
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
const dangerousChance = 0.28;
const enemyChance = 0.18;
const dangerousFixtureOffsetY = 56;
const fixtureEnemySpeedPxPerSec = 0;
const stompLedgeOffsetX = 12;
const stompLedgeExtraWidth = 44;
const stompEnemyOffsetX = 34;

interface GeneratedBatch {
  readonly platforms: Platform[];
  readonly enemies: Enemy[];
}

/**
 * Generate seeded climbing tiers ahead of the rising camera.
 * Every tier guarantees a reachable safe platform (Normal or Bouncy) with
 * horizontal clearance away from any optional Dangerous spike platform.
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

    const baseFloor: Platform = {
      id: this.nextPlatformId++,
      x: playableMinX,
      y: startBaselineY,
      width: playableMaxX - playableMinX,
      height: platformDefaults.height,
      kind: "normal",
    };
    const batch = fixture
      ? this.createFixture(fixture)
      : this.createUpcomingTiers();
    loop.emit({
      type: "platformsReset",
      platforms: [baseFloor, ...batch.platforms],
    });
    loop.emit({ type: "enemiesReset", enemies: batch.enemies });
  }

  /** Generate deterministic layouts strictly for gated browser-test fixtures. */
  private createFixture(fixture: FixtureMode): GeneratedBatch {
    const center = viewport.width / 2;
    if (fixture === "bouncy") {
      return {
        platforms: [
          this.createFixturePlatform("bouncy", center, blockHeightPx),
        ],
        enemies: [],
      };
    }
    if (fixture === "dangerous") {
      return {
        platforms: [
          this.createFixturePlatform(
            "dangerous",
            center,
            dangerousFixtureOffsetY,
          ),
        ],
        enemies: [],
      };
    }
    return this.createStompFixture(center);
  }

  /** Build a single centered fixture platform above the starting baseline. */
  private createFixturePlatform(
    kind: "bouncy" | "dangerous",
    center: number,
    offsetY: number,
  ): Platform {
    const width =
      kind === "bouncy"
        ? platformDefaults.bouncyWidth
        : platformDefaults.dangerousWidth;
    return {
      id: this.nextPlatformId++,
      x: center - width / 2,
      y: startBaselineY - offsetY,
      width,
      height: platformDefaults.height,
      kind,
    };
  }

  /** Build a Normal ledge with a stationary enemy offset right for stomp testing. */
  private createStompFixture(center: number): GeneratedBatch {
    const ledgeX =
      center - platformDefaults.normalWidth / 2 - stompLedgeOffsetX;
    const ledgeWidth = platformDefaults.normalWidth + stompLedgeExtraWidth;
    const ledgeY = startBaselineY - blockHeightPx;
    return {
      platforms: [
        {
          id: this.nextPlatformId++,
          x: ledgeX,
          y: ledgeY,
          width: ledgeWidth,
          height: platformDefaults.height,
          kind: "normal",
        },
      ],
      enemies: [
        {
          id: this.nextEnemyId++,
          x: center + stompEnemyOffsetX,
          y: ledgeY - enemyBounds.height,
          width: enemyBounds.width,
          height: enemyBounds.height,
          vx: fixtureEnemySpeedPxPerSec,
          minX: ledgeX,
          maxX: ledgeX + ledgeWidth,
        },
      ],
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
  }

  /** Fill climbing tiers until generation stays ahead of the spawn horizon. */
  private createUpcomingTiers(): GeneratedBatch {
    const targetTop = this.cameraTop - cameraConfig.spawnAheadPx;
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    while (this.nextTierY > targetTop) {
      const safe = this.createSafePlatform(this.nextTierIndex, this.nextTierY);
      platforms.push(safe);
      const hazard = this.maybeCreateHazard(this.nextTierIndex, safe);
      if (hazard) platforms.push(hazard);
      const enemy = this.maybeCreateEnemy(this.nextTierIndex, safe);
      if (enemy) enemies.push(enemy);
      this.nextTierY -= blockHeightPx;
      this.nextTierIndex++;
    }
    return { platforms, enemies };
  }

  /** Create one guaranteed reachable safe platform (Normal or Bouncy). */
  private createSafePlatform(tierIndex: number, y: number): Platform {
    const bouncy = tierIndex >= bouncyUnlockTier && this.rng() < bouncyChance;
    const kind = bouncy ? "bouncy" : "normal";
    const width = bouncy
      ? platformDefaults.bouncyWidth
      : platformDefaults.normalWidth;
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

  /** Optionally place a Dangerous spike platform with safe horizontal clearance. */
  private maybeCreateHazard(
    tierIndex: number,
    safe: Platform,
  ): Platform | undefined {
    if (tierIndex < dangerousUnlockTier || this.rng() >= dangerousChance) {
      return undefined;
    }
    const width = platformDefaults.dangerousWidth;
    const clearance = platformDefaults.hazardClearancePx;
    const leftSlotEnd = safe.x - clearance;
    const rightSlotStart = safe.x + safe.width + clearance;
    const fitsLeft = leftSlotEnd - playableMinX >= width;
    const fitsRight = playableMaxX - rightSlotStart >= width;
    if (!fitsLeft && !fitsRight) return undefined;
    const placeLeft =
      fitsLeft && (!fitsRight || this.rng() < coinFlipThreshold);
    const x = placeLeft
      ? Math.round(
          playableMinX + this.rng() * (leftSlotEnd - playableMinX - width),
        )
      : Math.round(
          rightSlotStart + this.rng() * (playableMaxX - rightSlotStart - width),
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

  /** Optionally spawn a patrol enemy strictly on a safe Normal host platform. */
  private maybeCreateEnemy(
    tierIndex: number,
    safe: Platform,
  ): Enemy | undefined {
    if (
      tierIndex < enemyUnlockTier ||
      safe.kind !== "normal" ||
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
