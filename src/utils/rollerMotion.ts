import {
  fixedStepSeconds,
  platformDefaults,
  playableMaxX,
  playableMinX,
  rollerConfig,
} from "../config";
import type { Enemy, Platform } from "../events/types";
import { createRng } from "../game/Rng";

/** Separate RNG salt so roller spawning never perturbs PlatformGenerator seeds. */
export const rollerSeedSalt = 0x51a7c3d1;

/** Create the dedicated deterministic RNG stream used for Climb-mode roller spawns. */
export function createRollerRng(seed: number): () => number {
  return createRng(seed ^ rollerSeedSalt);
}

/** Pick the next seeded roller spawn delay in ticks within configured bounds. */
export function nextRollerCooldown(rng: () => number): number {
  const span =
    rollerConfig.maxSpawnIntervalTicks - rollerConfig.minSpawnIntervalTicks;
  return rollerConfig.minSpawnIntervalTicks + Math.floor(rng() * (span + 1));
}

/** Return true if any full-width Boss Arena deck is currently inside the visible camera. */
export function hasVisibleFullWidthPlatform(
  platforms: readonly Platform[],
  cameraTop: number,
  cameraBottom: number,
): boolean {
  const fullWidth = playableMaxX - playableMinX;
  return platforms.some(
    (p) =>
      p.width >= fullWidth &&
      p.y + p.height >= cameraTop &&
      p.y <= cameraBottom,
  );
}

/** Build a new unstompable rolling enemy just above the visible top edge of the camera. */
export function createRollerEnemy(
  id: number,
  cameraTop: number,
  rng: () => number,
): Enemy {
  const minX = playableMinX + rollerConfig.spawnEdgeInsetPx;
  const maxX =
    playableMaxX - rollerConfig.width - rollerConfig.spawnEdgeInsetPx;
  const span = Math.max(0, maxX - minX);
  const direction = rng() < 0.5 ? -1 : 1;
  return {
    id,
    x: Math.round(minX + rng() * span),
    y: cameraTop - rollerConfig.spawnAboveTopPx,
    width: rollerConfig.width,
    height: rollerConfig.height,
    vx: direction * rollerConfig.speedPxPerSec,
    vy: 0,
    rollAngle: 0,
    minX: playableMinX,
    maxX: playableMaxX,
    kind: "roller",
  };
}

/** Find the highest platform (Normal, Bouncy, or Dangerous) catching a descending roller. */
function findSupportingPlatform(
  nextX: number,
  width: number,
  prevBottom: number,
  nextBottom: number,
  platforms: readonly Platform[],
): Platform | undefined {
  const right = nextX + width;
  let best: Platform | undefined;
  for (const platform of platforms) {
    const overlapsX = right > platform.x && nextX < platform.x + platform.width;
    const crossedTop =
      prevBottom <= platform.y + platformDefaults.landingTolerancePx &&
      nextBottom >= platform.y;
    if (overlapsX && crossedTop && (!best || platform.y < best.y)) {
      best = platform;
    }
  }
  return best;
}

/** Advance a roller horizontally with wall rebounds, gravity, support snapping, and wheel rotation. */
export function stepRollerEnemy(
  enemy: Enemy,
  platforms: readonly Platform[],
): Enemy {
  const rightLimit = enemy.maxX - enemy.width;
  let nextX = enemy.x + enemy.vx * fixedStepSeconds;
  let nextVx = enemy.vx;
  if (nextX <= enemy.minX) {
    nextX = enemy.minX;
    nextVx = Math.abs(enemy.vx);
  } else if (nextX >= rightLimit) {
    nextX = rightLimit;
    nextVx = -Math.abs(enemy.vx);
  }

  const nextVy = Math.min(
    rollerConfig.maxFallSpeedPxPerSec,
    (enemy.vy ?? 0) + rollerConfig.gravityPxPerSecSq * fixedStepSeconds,
  );
  const prevBottom = enemy.y + enemy.height;
  const candidateY = enemy.y + nextVy * fixedStepSeconds;
  const landed = findSupportingPlatform(
    nextX,
    enemy.width,
    prevBottom,
    candidateY + enemy.height,
    platforms,
  );
  const radius = enemy.width / 2;
  return {
    ...enemy,
    x: nextX,
    y: landed ? landed.y - enemy.height : candidateY,
    vx: nextVx,
    vy: landed ? 0 : nextVy,
    rollAngle:
      (enemy.rollAngle ?? 0) +
      ((nextX - enemy.x) / radius) * rollerConfig.spinScale,
  };
}
