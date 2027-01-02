/** Logical viewport dimensions in pixels (portrait tower). */
export const viewport = { width: 480, height: 640 } as const;

/** Fixed simulation cadence shared by GameSession and domain physics. */
export const ticksPerSecond = 60;
export const fixedStepSeconds = 1 / ticksPerSecond;

/** Vertical distance in pixels representing one scored climbing block. */
export const blockHeightPx = 64;

/** Vertical interval in blocks between full-width Boss Arena / Extra-Life Star decks. */
export const extraLifeIntervalBlocks = 100;

/** Floating Extra-Life Star pickup dimensions and deck hover clearance in pixels. */
export const extraLifeBounds = {
  width: 28,
  height: 28,
  hoverOffsetPx: 8,
} as const;

/** Post-rescue invulnerability duration in fixed 60 Hz ticks (2.0 s). */
export const rescueInvulnerabilityTicks = 120;

/** Stage-1 Big Boss stats and split geometry on 100-block arena decks. */
export const bossBigConfig = {
  width: 68,
  height: 56,
  hp: 9,
  normalStompDamage: 1,
  fastFallStompDamage: 2,
  speedPxPerSec: 62,
  splitSpreadPx: 96,
} as const;

/** Stage-2 Medium Boss stats and split geometry into regular patrol enemies. */
export const bossMidConfig = {
  width: 44,
  height: 38,
  hp: 3,
  normalStompDamage: 1,
  fastFallStompDamage: 3,
  speedPxPerSec: 82,
  midCenterSpeedPxPerSec: 74,
  splitSpreadPx: 52,
  minionSpeedPxPerSec: 80,
} as const;

/** Per-wave boss HP scaling in Boss Rush mode (Wave 1 starts at base HP). */
export const bossRushHpScaling = {
  bigHpPerWave: 2,
  midHpStep: 1,
  midHpWaveInterval: 2,
} as const;

/**
 * Randomized directional knockback when stomping a Stage-1 or Stage-2 boss.
 * Angles are measured from vertical (`0` = straight up; `sin` -> X, `cos` -> Y).
 */
export const bossBounceConfig = {
  speedPxPerSec: 590,
  minAngleRad: (10 * Math.PI) / 180,
  maxAngleRad: (24 * Math.PI) / 180,
  knockbackTicks: 7,
} as const;

/** World Y coordinate of the starting base floor top (Y increases downward). */
export const startBaselineY = 560;

/** Solid side wall rail width in pixels; defines the playable inner bounds. */
export const wallWidthPx = 6;

/** Player collision hitbox dimensions in pixels. */
export const playerBounds = { width: 28, height: 36 } as const;

/** Shared platform dimensions and one-way landing tolerance in pixels. */
export const platformDefaults = {
  height: 14,
  normalWidth: 96,
  longNormalMinWidth: 144,
  longNormalMaxWidth: 192,
  bouncyWidth: 88,
  dangerousWidth: 84,
  landingTolerancePx: 8,
  // 2 × player width (56 px) clears typical coyote walk-offs (~54 px at tick 6 launch;
  // full-speed tick-6 normal jump ends at +58.3 px horizontally while clearing spike top by 0.33 px).
  hazardClearancePx: 56,
} as const;

/** Shared dimensions and horizontal hitbox forgiveness for spikes on Normal platforms. */
export const platformSpikeConfig = {
  widthPx: 24,
  heightPx: 9,
  hitboxInsetPx: 2,
} as const;

/** Shared patrol enemy dimensions, speed, top-stomp, and underneath-hit tolerances. */
export const enemyBounds = {
  width: 28,
  height: 24,
  speedPxPerSec: 75,
  stompTolerancePx: 10,
  underneathHitTolerancePx: 10,
} as const;

/** Tuning for the unstompable rolling spiky enemy creature in Climb mode. */
export const rollerConfig = {
  width: 28,
  height: 28,
  speedPxPerSec: 85,
  gravityPxPerSecSq: 720,
  maxFallSpeedPxPerSec: 300,
  spinScale: 0.45,
  unlockBlock: 6,
  initialSpawnDelayTicks: 150,
  minSpawnIntervalTicks: 300,
  maxSpawnIntervalTicks: 450,
  maxActive: 1,
  spawnAboveTopPx: 32,
  spawnEdgeInsetPx: 40,
} as const;

/** Shared camera peak-follow, spawning, and culling bounds (no auto-scroll). */
export const cameraConfig = {
  followTopRatio: 0.42,
  spawnAheadPx: 256,
  cullBelowPx: 128,
} as const;

/** Playable inner wall bounds and derived player horizontal clamping limits. */
export const playableMinX = wallWidthPx;
export const playableMaxX = viewport.width - wallWidthPx;
export const minPlayerX = playableMinX;
export const maxPlayerX = playableMaxX - playerBounds.width;
