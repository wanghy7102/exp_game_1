import {
  bossBigConfig,
  enemyBounds,
  extraLifeBounds,
  extraLifeIntervalBlocks,
  platformDefaults,
  playableMaxX,
  playableMinX,
  playerBounds,
  viewport,
} from "../config";
import type { Enemy, ExtraLifePickup, Platform } from "../events/types";

const longNormalChance = 0.32;
const bouncyUnlockTier = 2;
const bouncyChance = 0.18;

// Discrete 60 Hz bouncy apex (~198.3 px) + player height (36 px) ≈ 234.3 px,
// leaving clearance under a tier +4 platform bottom (4 × 64 - 14 = 242 px).
export const bouncyClearanceTiers = 4;
// Because 234.3 px < 4 × 64 = 256 px (21.7 px clearance under the deck top and bossBig feet),
// keeping the 3 tiers directly below each boss deck Normal-only prevents bouncy launches into
// bossBig while allowing Bouncy pads on tier % extraLifeIntervalBlocks === 1 (requires interval > 3).
export const bossApproachClearanceTiers = 3;
// Margin of one full player width on each side keeps edge bounces clear of hazards/enemies.
export const bouncyColumnMarginPx = playerBounds.width;

export interface Interval {
  readonly start: number;
  readonly end: number;
}

export interface RecentBouncy {
  readonly tierIndex: number;
  readonly x: number;
  readonly width: number;
}

/** Subtract blocked horizontal spans from allowed spans, preserving order. */
export function subtractIntervals(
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

/** Return active bouncy pads strictly 1..bouncyClearanceTiers below tierIndex. */
export function activeBouncyBelow(
  pads: readonly RecentBouncy[],
  tierIndex: number,
): RecentBouncy[] {
  return pads.filter((b) => {
    const delta = tierIndex - b.tierIndex;
    return delta >= 1 && delta <= bouncyClearanceTiers;
  });
}

/** Return true if a horizontal span overlaps any active bouncy launch column below. */
export function overlapsRecentBouncy(
  pads: readonly RecentBouncy[],
  x: number,
  width: number,
  tierIndex: number,
): boolean {
  const margin = bouncyColumnMarginPx;
  return activeBouncyBelow(pads, tierIndex).some(
    (b) => x < b.x + b.width + margin && x + width > b.x - margin,
  );
}

/** Return horizontal intervals that can host a Dangerous spike platform safely. */
export function findHazardSlots(
  safe: Platform,
  pads: readonly RecentBouncy[],
  tierIndex: number,
): Interval[] {
  const width = platformDefaults.dangerousWidth;
  const clearance = platformDefaults.hazardClearancePx;
  const allowed: Interval[] = [
    { start: playableMinX, end: safe.x - clearance },
    { start: safe.x + safe.width + clearance, end: playableMaxX },
  ];
  const blocked: Interval[] = activeBouncyBelow(pads, tierIndex).map((b) => ({
    start: b.x - bouncyColumnMarginPx,
    end: b.x + b.width + bouncyColumnMarginPx,
  }));
  return subtractIntervals(allowed, blocked).filter(
    (slot) => slot.end - slot.start >= width,
  );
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

/**
 * Return true when tierIndex sits within clearanceTiers below a boss arena deck.
 * Assumes `arenaInterval > 0` and `tierIndex >= 0`.
 */
export function isApproachingBossArena(
  tierIndex: number,
  arenaInterval: number,
  clearanceTiers: number,
): boolean {
  if (arenaInterval <= 0 || tierIndex < 0) return false;
  const dist = arenaInterval - (tierIndex % arenaInterval);
  return dist >= 1 && dist <= clearanceTiers;
}

/**
 * Roll the safe platform kind for tierIndex, keeping the clearance zone beneath
 * each 5-block boss deck Normal-only so bouncy launches never hit bossBig from below.
 */
export function rollSafePlatformKind(
  tierIndex: number,
  rng: () => number,
  forcedKind?: "normal" | "bouncy",
): "normal" | "bouncy" {
  if (forcedKind) return forcedKind;
  const approaching = isApproachingBossArena(
    tierIndex,
    extraLifeIntervalBlocks,
    bossApproachClearanceTiers,
  );
  const allowBouncy =
    !approaching && tierIndex >= bouncyUnlockTier && rng() < bouncyChance;
  return allowBouncy ? "bouncy" : "normal";
}

/** Build a full-width Normal floor (starting base or 5-block boss arena deck) at y. */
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

/** Choose left or right horizontal step direction without pinning against either wall. */
export function chooseStepDirection(
  prevCenterX: number,
  minCenterX: number,
  maxCenterX: number,
  minStepPx: number,
  rng: () => number,
): -1 | 1 {
  const coinFlipThreshold = 0.5;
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
