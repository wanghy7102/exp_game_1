import {
  bossBigConfig,
  enemyBounds,
  extraLifeBounds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  viewport,
} from "../config";
import type { Enemy, ExtraLifePickup, Platform } from "../events/types";
import type { Interval } from "./GeneratorIntervals";

const longNormalChance = 0.32;
const coinFlipThreshold = 0.5;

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
