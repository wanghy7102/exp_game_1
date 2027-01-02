import {
  maxPlayerX,
  minPlayerX,
  platformDefaults,
  platformSpikeConfig,
  playerBounds,
  viewport,
} from "../config";
import type { DeathReason, Enemy, Platform } from "../events/types";

/**
 * Return true if the player contacts a lethal spike patch atop a Normal platform.
 * One-way Normal ledges allow ascending cleanly from below when feet started underneath.
 */
export function overlapsSurfaceSpikes(
  player: {
    x: number;
    y: number;
    prevY: number;
    vy: number;
    width: number;
    height: number;
  },
  platform: Platform,
): boolean {
  const spikes = platform.spikes;
  if (!spikes || platform.kind !== "normal") return false;
  const prevBottom = player.prevY + player.height;
  // Ignore underside head contact while rising through a one-way Normal ledge.
  if (
    player.vy < 0 &&
    prevBottom > platform.y + platformDefaults.landingTolerancePx
  ) {
    return false;
  }
  const inset = platformSpikeConfig.hitboxInsetPx;
  const width = spikes.width - inset * 2;
  if (width <= 0) return false;
  return overlaps(
    player.x,
    player.y,
    player.width,
    player.height,
    platform.x + spikes.offsetX + inset,
    platform.y - platformSpikeConfig.heightPx,
    width,
    platformSpikeConfig.heightPx,
  );
}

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

/** Measure horizontal distance from a candidate player span to the nearest enemy. */
function nearestEnemyDistance(x: number, enemies: readonly Enemy[]): number {
  const centerX = x + playerBounds.width / 2;
  let best = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    best = Math.min(best, Math.abs(enemy.x + enemy.width / 2 - centerX));
  }
  return best;
}

/** Pick the candidate X maximizing distance to the nearest enemy on a crowded ledge. */
function pickMaxSeparationX(
  ledgeEnemies: readonly Enemy[],
  minOnLedge: number,
  maxOnLedge: number,
): number {
  const sorted = [...ledgeEnemies].sort((a, b) => a.x - b.x);
  const candidates: number[] = [minOnLedge, maxOnLedge];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (!prev || !curr) continue;
    const mid = Math.round(
      (prev.x + prev.width + curr.x - playerBounds.width) / 2,
    );
    candidates.push(Math.max(minOnLedge, Math.min(maxOnLedge, mid)));
  }
  let bestX = minOnLedge;
  let bestDist = -1;
  for (const candidate of candidates) {
    const dist = nearestEnemyDistance(candidate, ledgeEnemies);
    if (dist > bestDist) {
      bestDist = dist;
      bestX = candidate;
    }
  }
  return bestX;
}

/** Return the widest spike-free horizontal span `[start, end]` on a rescue ledge. */
function safeLedgeSpan(target: Platform): { start: number; end: number } {
  const spikes = target.spikes;
  if (!spikes) return { start: target.x, end: target.x + target.width };
  const leftEnd = target.x + spikes.offsetX;
  const rightStart = leftEnd + spikes.width;
  const leftWidth = leftEnd - target.x;
  const rightWidth = target.x + target.width - rightStart;
  return rightWidth >= leftWidth
    ? { start: rightStart, end: target.x + target.width }
    : { start: target.x, end: leftEnd };
}

/** Choose a horizontal spawn position on target, clear of surface spikes and enemies. */
function chooseRescueX(
  target: Platform,
  playerX: number,
  enemies: readonly Enemy[],
): number {
  const safeSpan = safeLedgeSpan(target);
  const minOnLedge = Math.max(minPlayerX, safeSpan.start);
  const maxOnLedge = Math.min(maxPlayerX, safeSpan.end - playerBounds.width);
  if (maxOnLedge <= minOnLedge) return minOnLedge;
  const ledgeEnemies = enemies.filter((e) => e.y + e.height === target.y);
  if (ledgeEnemies.length === 0) {
    return Math.max(minOnLedge, Math.min(maxOnLedge, Math.round(playerX)));
  }
  if (ledgeEnemies.length === 1) {
    const enemy = ledgeEnemies[0];
    if (!enemy) return minOnLedge;
    const enemyCenterX = enemy.x + enemy.width / 2;
    return enemyCenterX > (safeSpan.start + safeSpan.end) / 2
      ? minOnLedge
      : maxOnLedge;
  }
  return pickMaxSeparationX(ledgeEnemies, minOnLedge, maxOnLedge);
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
