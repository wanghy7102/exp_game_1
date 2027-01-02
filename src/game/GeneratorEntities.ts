import {
  bossBigConfig,
  enemyBounds,
  extraLifeBounds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  viewport,
} from "../config";
import type { EventLoop } from "../events/EventLoop";
import type { Enemy, Events, ExtraLifePickup, Platform } from "../events/types";
import type { GeneratedBatch } from "./FixtureLayouts";
import {
  createOptionalSurfaceSpikes,
  findHazardSlots,
  minEnemyTierSpacing,
  overlapsRecentBouncy,
  type HazardPlacementContext,
  type Interval,
  type TierSpan,
} from "./GeneratorIntervals";

/** Compute 0-based bottom-to-top layer indices so platforms on the same Y drop together. */
export function computeDropLayers(platforms: readonly Platform[]): number[] {
  const uniqueYs = [...new Set(platforms.map((p) => p.y))].sort(
    (a, b) => b - a,
  );
  const layerByY = new Map(uniqueYs.map((y, index) => [y, index]));
  return platforms.map((p) => layerByY.get(p.y) ?? 0);
}

/** Emit newly generated platforms/enemies/pickups and optional drop animation. */
export function emitGeneratedBatch(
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
        platformLayers: computeDropLayers(batch.platforms),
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

/** Pick a validated safe slot and construct a Dangerous spike platform, if any fits. */
export function createOptionalHazard(
  id: number,
  ctx: HazardPlacementContext,
  rng: () => number,
): Platform | undefined {
  const slots = findHazardSlots(ctx);
  if (slots.length === 0) return undefined;
  const slot = slots[Math.floor(rng() * slots.length)];
  return slot ? createHazardInSlot(id, ctx.safe.y, slot, rng) : undefined;
}

const longNormalChance = 0.32;
const coinFlipThreshold = 0.5;
const enemyUnlockTier = 5;
const enemyChance = 0.18;
const dangerousUnlockTier = 3;
const dangerousChance = 0.28;

/** Attach either a localized surface spike patch or a standalone hazard to a regular tier. */
export function attachTierHazard(
  nextPlatformId: number,
  hasEnemy: boolean,
  ctx: HazardPlacementContext,
  platforms: Platform[],
  rng: () => number,
): boolean {
  const spikes = hasEnemy
    ? undefined
    : createOptionalSurfaceSpikes(ctx.tierIndex, ctx, rng);
  if (spikes) {
    platforms[0] = { ...ctx.safe, spikes };
    return false;
  }
  const hazard = createTierHazard(nextPlatformId, hasEnemy, ctx, rng);
  if (!hazard) return false;
  platforms.push(hazard);
  return true;
}

/** Optionally spawn a Dangerous spike platform clear of corridors, ceilings, pads, and enemies. */
export function createTierHazard(
  id: number,
  hasEnemy: boolean,
  ctx: HazardPlacementContext,
  rng: () => number,
): Platform | undefined {
  const skip =
    hasEnemy ||
    ctx.safe.kind !== "normal" ||
    ctx.tierIndex < dangerousUnlockTier ||
    rng() >= dangerousChance;
  return skip ? undefined : createOptionalHazard(id, ctx, rng);
}

/** Optionally spawn a patrol enemy clear of bouncy pads and adjacent enemy tiers. */
export function createOptionalEnemy(
  id: number,
  tierIndex: number,
  safe: Platform,
  lastEnemyTier: number,
  recentBouncy: readonly TierSpan[],
  rng: () => number,
): Enemy | undefined {
  const blocked =
    tierIndex < enemyUnlockTier ||
    safe.kind !== "normal" ||
    tierIndex - lastEnemyTier < minEnemyTierSpacing ||
    overlapsRecentBouncy(recentBouncy, safe.x, safe.width, tierIndex) ||
    rng() >= enemyChance;
  if (blocked) return undefined;
  return createEnemyOnHost(id, safe, rng() < coinFlipThreshold ? -1 : 1, rng);
}

/** Choose width for a safe platform (varying Normal ledges between standard and long). */
export function pickSafePlatformWidth(
  kind: "normal" | "bouncy",
  rng: () => number,
): number {
  if (kind === "bouncy") return platformDefaults.bouncyWidth;
  if (rng() >= longNormalChance) return platformDefaults.normalWidth;
  const min = platformDefaults.longNormalMinWidth;
  const span = platformDefaults.longNormalMaxWidth - min;
  return Math.round(min + rng() * span);
}

/** Build a full-width Normal floor (starting base or 100-block boss arena deck) at y. */
export function createFullWidthFloor(id: number, y: number): Platform {
  return {
    id,
    x: playableMinX,
    y,
    width: playableMaxX - playableMinX,
    height: platformDefaults.height,
    kind: "normal",
  };
}

/** Build a floating Extra-Life Star pickup centered above deckY. */
export function createExtraLifePickup(
  id: number,
  deckY: number,
): ExtraLifePickup {
  return {
    id,
    x: Math.round((viewport.width - extraLifeBounds.width) / 2),
    y: deckY - extraLifeBounds.height - extraLifeBounds.hoverOffsetPx,
    width: extraLifeBounds.width,
    height: extraLifeBounds.height,
  };
}

/** Build a Stage-1 Big Boss centered on a full-width arena deck. */
export function createBigBoss(
  id: number,
  deckY: number,
  bossTier: number,
): Enemy {
  return {
    id,
    x: Math.round((viewport.width - bossBigConfig.width) / 2),
    y: deckY - bossBigConfig.height,
    width: bossBigConfig.width,
    height: bossBigConfig.height,
    vx: bossBigConfig.speedPxPerSec,
    minX: playableMinX,
    maxX: playableMaxX,
    kind: "bossBig",
    hp: bossBigConfig.hp,
    maxHp: bossBigConfig.hp,
    bossTier,
  };
}

/** Build a Dangerous spike platform positioned inside a validated safe interval. */
export function createHazardInSlot(
  id: number,
  y: number,
  slot: Interval,
  rng: () => number,
): Platform {
  const width = platformDefaults.dangerousWidth;
  const x = Math.round(slot.start + rng() * (slot.end - slot.start - width));
  return {
    id,
    x,
    y,
    width,
    height: platformDefaults.height,
    kind: "dangerous",
  };
}

/** Build a patrol enemy bound strictly to its host platform. */
export function createEnemyOnHost(
  id: number,
  host: Platform,
  direction: -1 | 1,
  rng: () => number,
): Enemy {
  const spawnSpan = Math.max(0, host.width - enemyBounds.width);
  return {
    id,
    x: Math.round(host.x + rng() * spawnSpan),
    y: host.y - enemyBounds.height,
    width: enemyBounds.width,
    height: enemyBounds.height,
    vx: direction * enemyBounds.speedPxPerSec,
    minX: host.x,
    maxX: host.x + host.width,
    kind: "patrol",
  };
}

/** Choose left or right horizontal step direction without pinning against either tower wall. */
export function chooseStepDirection(
  prevCenterX: number,
  minCenterX: number,
  maxCenterX: number,
  minStepPx: number,
  rng: () => number,
): -1 | 1 {
  if (prevCenterX - minStepPx < minCenterX) return 1;
  if (prevCenterX + minStepPx > maxCenterX) return -1;
  return rng() < coinFlipThreshold ? -1 : 1;
}

/** Compute the next safe Normal or Bouncy platform clamped within playable tower walls. */
export function createReachableSafePlatform(
  id: number,
  y: number,
  kind: "normal" | "bouncy",
  prevCenterX: number,
  minStepPx: number,
  maxDeltaPx: number,
  rng: () => number,
): { platform: Platform; centerX: number } {
  const width = pickSafePlatformWidth(kind, rng);
  const halfWidth = width / 2;
  const minCenterX = playableMinX + halfWidth;
  const maxCenterX = playableMaxX - halfWidth;
  const dir = chooseStepDirection(
    prevCenterX,
    minCenterX,
    maxCenterX,
    minStepPx,
    rng,
  );
  const step = minStepPx + rng() * (maxDeltaPx - minStepPx);
  const centerX = Math.max(
    minCenterX,
    Math.min(maxCenterX, prevCenterX + dir * step),
  );
  return {
    platform: {
      id,
      x: Math.round(centerX - halfWidth),
      y,
      width,
      height: platformDefaults.height,
      kind,
    },
    centerX,
  };
}
