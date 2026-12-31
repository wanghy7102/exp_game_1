import {
  extraLifeBounds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  playerBounds,
  viewport,
} from "../config";
import type { ExtraLifePickup, Platform } from "../events/types";

const longNormalChance = 0.32;

// Discrete 60 Hz bouncy apex (~198.3 px) + player height (36 px) ≈ 234.3 px,
// leaving clearance under a tier +4 platform bottom (4 × 64 - 14 = 242 px).
export const bouncyClearanceTiers = 4;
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

/** Build a full-width Normal floor (starting base or 100-block extra-life deck) at y. */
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

/** Build a floating Extra-Life Totem pickup centered above deckY. */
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
