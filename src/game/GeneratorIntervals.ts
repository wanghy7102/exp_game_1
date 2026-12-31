import {
  enemyBounds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  playerBounds,
} from "../config";
import type { Enemy, EnemyKind, Platform } from "../events/types";

const longNormalChance = 0.32;

// Discrete 60 Hz bouncy apex (~198.3 px) + player height (36 px) ≈ 234.3 px,
// leaving clearance under a tier +4 platform bottom (4 × 64 - 14 = 242 px).
export const bouncyClearanceTiers = 4;
// 2 × player width (56 px) guards bouncy launches alongside jump-corridor clearance.
// Note: max running drift at apex reaches ~121 px; current maxHorizontalDeltaPx + dangerousWidth
// further prevent T+0..T+3 overhang traps.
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

/** Build a full-width Normal starting floor or Checkpoint platform at y. */
export function createFullWidthFloor(
  id: number,
  y: number,
  kind: "normal" | "checkpoint",
): Platform {
  return {
    id,
    x: playableMinX,
    y,
    width: playableMaxX - playableMinX,
    height: platformDefaults.height,
    kind,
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

/** Build a patrol or wide-ledge helmet enemy bound strictly to its host platform. */
export function createEnemyOnHost(
  id: number,
  host: Platform,
  kind: EnemyKind,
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
    kind,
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
