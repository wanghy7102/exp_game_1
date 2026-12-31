import { bossBounceConfig } from "../config";
import type { EnemyKind } from "../events/types";

/** Salt keeps boss bounce randomness independent from PlatformGenerator's RNG stream. */
export const bossBounceSeedSalt = 0x5f3759df;

const coinFlipThreshold = 0.5;
const leftDirection = -1;
const rightDirection = 1;

export interface BossBounceVelocity {
  readonly bounceVx?: number;
  readonly bounceVy?: number;
}

/**
 * Sample a deterministic diagonal launch velocity (px/s) when stomping a boss.
 * Angles are measured from vertical (`0` = straight up, `sin` -> X, `cos` -> Y),
 * and negative `bounceVy` is upward (world Y increases downward). Regular patrol
 * stomps return an empty object so Player preserves its standard vertical bounce.
 */
export function pickBossBounceVelocity(
  enemyKind: EnemyKind,
  rng: () => number,
): BossBounceVelocity {
  if (enemyKind !== "bossBig" && enemyKind !== "bossMid") return {};
  const direction = rng() < coinFlipThreshold ? leftDirection : rightDirection;
  const angle =
    bossBounceConfig.minAngleRad +
    rng() * (bossBounceConfig.maxAngleRad - bossBounceConfig.minAngleRad);
  return {
    bounceVx: Math.round(
      direction * bossBounceConfig.speedPxPerSec * Math.sin(angle),
    ),
    bounceVy: -Math.round(bossBounceConfig.speedPxPerSec * Math.cos(angle)),
  };
}
