/** Logical viewport dimensions in pixels (portrait tower). */
export const viewport = { width: 480, height: 640 } as const;

/** Fixed simulation cadence shared by GameSession and domain physics. */
export const ticksPerSecond = 60;
export const fixedStepSeconds = 1 / ticksPerSecond;

/** Vertical distance in pixels representing one scored climbing block. */
export const blockHeightPx = 64;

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
  bouncyWidth: 88,
  dangerousWidth: 84,
  landingTolerancePx: 8,
  hazardClearancePx: 36,
} as const;

/** Shared patrol enemy dimensions, speed, and top-stomp tolerance. */
export const enemyBounds = {
  width: 28,
  height: 24,
  speedPxPerSec: 75,
  stompTolerancePx: 10,
} as const;

/** Shared camera auto-scroll, speed ramp, follow, spawning, and culling bounds. */
export const cameraConfig = {
  baseAutoScrollPxPerSec: 36,
  maxAutoScrollPxPerSec: 150,
  scrollRampBlocks: 60,
  followTopRatio: 0.42,
  spawnAheadPx: 256,
  cullBelowPx: 128,
} as const;

/** Playable inner wall bounds and derived player horizontal clamping limits. */
export const playableMinX = wallWidthPx;
export const playableMaxX = viewport.width - wallWidthPx;
export const minPlayerX = playableMinX;
export const maxPlayerX = playableMaxX - playerBounds.width;
