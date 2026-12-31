import {
  maxPlayerX,
  minPlayerX,
  platformDefaults,
  playerBounds,
  viewport,
} from "../config";
import type { DeathReason, Enemy, Platform } from "../events/types";

/** Test axis-aligned bounding box overlap between two rectangles. */
export function overlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/** Return the highest-priority lethal reason for this tick, if any. */
export function classifyFatalReason(
  spikeHit: boolean,
  enemyHit: boolean,
  fellOff: boolean,
): DeathReason | undefined {
  if (spikeHit) return "spike";
  if (enemyHit) return "enemy";
  if (fellOff) return "fall";
  return undefined;
}

export interface RescueParams {
  readonly playerX: number;
  readonly playerFeetY: number;
  readonly platforms: readonly Platform[];
  readonly enemies: readonly Enemy[];
  readonly cameraTop: number;
  readonly cameraBottom: number;
}

/** Pick the safest visible platform underneath playerFeetY (or lowest visible safe ledge). */
function selectRescuePlatform(
  playerCenterX: number,
  playerFeetY: number,
  platforms: readonly Platform[],
  cameraTop: number,
  cameraBottom: number,
): Platform | undefined {
  const minY = cameraTop + playerBounds.height;
  // Require the full platform body to sit inside the visible camera above the bottom edge.
  const maxY = cameraBottom - platformDefaults.height;
  const visibleSafe = platforms.filter(
    (p) => p.kind !== "dangerous" && p.y >= minY && p.y <= maxY,
  );
  if (visibleSafe.length === 0) return undefined;

  const below = visibleSafe.filter(
    (p) => p.y >= playerFeetY - platformDefaults.landingTolerancePx,
  );
  if (below.length === 0) {
    return [...visibleSafe].sort((a, b) => b.y - a.y)[0];
  }
  return [...below].sort((a, b) => {
    if (a.y !== b.y) return a.y - b.y;
    const distA = Math.abs(a.x + a.width / 2 - playerCenterX);
    const distB = Math.abs(b.x + b.width / 2 - playerCenterX);
    return distA - distB;
  })[0];
}

/** Choose a horizontal spawn position on target, maximizing separation from any patrolling enemy. */
function chooseRescueX(
  target: Platform,
  playerX: number,
  enemies: readonly Enemy[],
): number {
  const minOnLedge = Math.max(minPlayerX, target.x);
  const maxOnLedge = Math.min(
    maxPlayerX,
    target.x + target.width - playerBounds.width,
  );
  if (maxOnLedge <= minOnLedge) return minOnLedge;
  const enemy = enemies.find((e) => e.y + e.height === target.y);
  if (!enemy) {
    return Math.max(minOnLedge, Math.min(maxOnLedge, Math.round(playerX)));
  }
  const enemyCenterX = enemy.x + enemy.width / 2;
  const targetCenterX = target.x + target.width / 2;
  return enemyCenterX > targetCenterX ? minOnLedge : maxOnLedge;
}

/**
 * Compute a safe respawn position on the nearest visible safe platform underneath
 * the player when an Extra-Life Totem triggers. Falls back safely if none is visible.
 */
export function findRescuePosition(params: RescueParams): {
  x: number;
  y: number;
} {
  const playerCenterX = params.playerX + playerBounds.width / 2;
  const target = selectRescuePlatform(
    playerCenterX,
    params.playerFeetY,
    params.platforms,
    params.cameraTop,
    params.cameraBottom,
  );
  if (!target) {
    return {
      x: Math.round((viewport.width - playerBounds.width) / 2),
      y: Math.round(params.cameraTop + viewport.height / 2),
    };
  }
  return {
    x: chooseRescueX(target, params.playerX, params.enemies),
    y: target.y - playerBounds.height,
  };
}
