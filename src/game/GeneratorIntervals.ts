import {
  extraLifeIntervalBlocks,
  platformDefaults,
  platformSpikeConfig,
  playableMaxX,
  playableMinX,
  playerBounds,
} from "../config";
import type { Platform, PlatformSpike } from "../events/types";

const bouncyUnlockTier = 2;
const bouncyChance = 0.18;
const surfaceSpikeUnlockTier = 4;
const surfaceSpikeChance = 0.24;

// Discrete 60 Hz bouncy apex (~198.3 px) + player height (36 px) ≈ 234.3 px,
// leaving clearance under a tier +4 platform bottom (4 × 64 - 14 = 242 px).
export const bouncyClearanceTiers = 4;
// Keep the full 4-tier bouncy clearance directly below each 100-block boss deck Normal-only
// so bouncy launches never propel the player into the lethal underside of bossBig.
export const bossApproachClearanceTiers = 4;
// 2 × player width (56 px) guards bouncy launches alongside jump-corridor clearance.
export const bouncyColumnMarginPx = playerBounds.width * 2;
// Normal jump head apex (158.8 px) and stomp-bounce head apex (142.5 px) reach tier +2.
export const enemyClearanceTiers = 2;
// 2 × player width (56 px) clears edge-overhang stomp bounces (+27 px overhang + drift).
export const enemyColumnMarginPx = playerBounds.width * 2;
// Minimum vertical tier delta between enemy hosts (leaves >= 1 enemy-free tier between).
export const minEnemyTierSpacing = 2;

export interface Interval {
  readonly start: number;
  readonly end: number;
}

export interface TierSpan {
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

/** Return recorded spans strictly 1..maxTiers below tierIndex. */
export function activeSpansBelow(
  spans: readonly TierSpan[],
  tierIndex: number,
  maxTiers: number,
): TierSpan[] {
  return spans.filter((span) => {
    const delta = tierIndex - span.tierIndex;
    return delta >= 1 && delta <= maxTiers;
  });
}

/** Retain recorded spans still within maxTiers below the current tierIndex. */
export function pruneSpans(
  spans: readonly TierSpan[],
  tierIndex: number,
  maxTiers: number,
): TierSpan[] {
  return spans.filter((span) => span.tierIndex > tierIndex - maxTiers);
}

/** Return true if `[x, x + width]` clears `prevPrevSafe` expanded by hazardClearancePx. */
export function clearsPrevPrevCeiling(
  x: number,
  width: number,
  prevPrevSafe: Platform | undefined,
): boolean {
  if (!prevPrevSafe) return true;
  const clearance = platformDefaults.hazardClearancePx;
  return (
    x + width <= prevPrevSafe.x - clearance ||
    x >= prevPrevSafe.x + prevPrevSafe.width + clearance
  );
}
/** Return true if a horizontal span overlaps any active bouncy launch column below. */
export function overlapsRecentBouncy(
  pads: readonly TierSpan[],
  x: number,
  width: number,
  tierIndex: number,
): boolean {
  const margin = bouncyColumnMarginPx;
  return activeSpansBelow(pads, tierIndex, bouncyClearanceTiers).some(
    (b) => x < b.x + b.width + margin && x + width > b.x - margin,
  );
}

/** Expand recorded spans horizontally by margin into blocked intervals. */
function expandSpans(spans: readonly TierSpan[], margin: number): Interval[] {
  return spans.map((span) => ({
    start: span.x - margin,
    end: span.x + span.width + margin,
  }));
}

export interface HazardPlacementContext {
  readonly safe: Platform;
  readonly prevSafe: Platform;
  readonly prevPrevSafe?: Platform;
  readonly pads: readonly TierSpan[];
  readonly enemies: readonly TierSpan[];
  readonly tierIndex: number;
}

/** Return horizontal intervals that can host a Dangerous spike platform safely. */
export function findHazardSlots(ctx: HazardPlacementContext): Interval[] {
  const { safe, prevSafe, prevPrevSafe, pads, enemies, tierIndex } = ctx;
  const clearance = platformDefaults.hazardClearancePx;
  // Protect the entire jump corridor [prevSafe, safe] plus prevPrevSafe (tier - 2)
  // because a full-hold normal jump from prevPrevSafe reaches 158.8 px head apex (> 114 px).
  const corridorStart = Math.min(prevSafe.x, safe.x) - clearance;
  const corridorEnd =
    Math.max(prevSafe.x + prevSafe.width, safe.x + safe.width) + clearance;
  const allowed: Interval[] = [
    { start: playableMinX, end: corridorStart },
    { start: corridorEnd, end: playableMaxX },
  ].filter((span) => span.end > span.start);
  const blocked: Interval[] = [
    ...expandSpans(
      activeSpansBelow(pads, tierIndex, bouncyClearanceTiers),
      bouncyColumnMarginPx,
    ),
    ...expandSpans(
      activeSpansBelow(enemies, tierIndex, enemyClearanceTiers),
      enemyColumnMarginPx,
    ),
    ...(prevPrevSafe
      ? [
          {
            start: prevPrevSafe.x - clearance,
            end: prevPrevSafe.x + prevPrevSafe.width + clearance,
          },
        ]
      : []),
  ];
  return subtractIntervals(allowed, blocked).filter(
    (slot) => slot.end - slot.start >= platformDefaults.dangerousWidth,
  );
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
 * each 100-block boss deck Normal-only so bouncy launches never hit bossBig from below.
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

/** Optionally spawn a localized spike patch at one end of an enemy-free Normal platform. */
export function createOptionalSurfaceSpikes(
  tierIndex: number,
  ctx: HazardPlacementContext,
  rng: () => number,
): PlatformSpike | undefined {
  const { safe, prevSafe, prevPrevSafe, pads } = ctx;
  const skip =
    tierIndex < surfaceSpikeUnlockTier ||
    safe.kind !== "normal" ||
    safe.width < platformDefaults.normalWidth ||
    rng() >= surfaceSpikeChance;
  if (skip) return undefined;
  const w = platformSpikeConfig.widthPx;
  const right = safe.width - w;
  const order =
    prevSafe.x + prevSafe.width / 2 <= safe.x + safe.width / 2
      ? [right, 0]
      : [0, right];
  for (const offsetX of order) {
    const sx = safe.x + offsetX;
    if (
      !overlapsRecentBouncy(pads, sx, w, tierIndex) &&
      clearsPrevPrevCeiling(sx, w, prevPrevSafe)
    ) {
      return { offsetX, width: w };
    }
  }
  return undefined;
}
