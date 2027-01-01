import {
  blockHeightPx,
  enemyBounds,
  extraLifeBounds,
  platformDefaults,
  startBaselineY,
} from "../config";
import type {
  Enemy,
  ExtraLifePickup,
  FixtureMode,
  Platform,
} from "../events/types";
import { createBigBoss } from "./GeneratorEntities";

const dangerousFixtureOffsetY = 56;
// Placed at y = 436 (bottom 450) so a jump passes through the pickup (460..488)
// and hits the spike with feet at 480.5 (< ledge top 496), rescuing onto the ledge.
const extraLifeFixtureSpikeOffsetY = 124;
const bossFixtureOffsetX = 54;
const bossFixtureUnlockOffsets = [1, 2] as const;
const fixtureEnemySpeedPxPerSec = 0;
const stompLedgeOffsetX = 12;
const stompLedgeExtraWidth = 44;
const stompEnemyOffsetX = 34;

export interface GeneratedBatch {
  readonly platforms: Platform[];
  readonly enemies: Enemy[];
  readonly pickups: ExtraLifePickup[];
}

/** Build a single centered fixture platform above the starting baseline. */
function createFixturePlatform(
  id: number,
  kind: "normal" | "bouncy" | "dangerous",
  center: number,
  offsetY: number,
): Platform {
  const width =
    kind === "bouncy"
      ? platformDefaults.bouncyWidth
      : kind === "dangerous"
        ? platformDefaults.dangerousWidth
        : platformDefaults.normalWidth;
  return {
    id,
    x: center - width / 2,
    y: startBaselineY - offsetY,
    width,
    height: platformDefaults.height,
    kind,
  };
}

/** Build a Normal ledge with a stationary enemy offset right for stomp testing. */
function createStompFixture(
  platformId: number,
  enemyId: number,
  center: number,
): GeneratedBatch {
  const ledgeX = center - platformDefaults.normalWidth / 2 - stompLedgeOffsetX;
  const ledgeWidth = platformDefaults.normalWidth + stompLedgeExtraWidth;
  const ledgeY = startBaselineY - blockHeightPx;
  return {
    platforms: [
      {
        id: platformId,
        x: ledgeX,
        y: ledgeY,
        width: ledgeWidth,
        height: platformDefaults.height,
        kind: "normal",
      },
    ],
    enemies: [
      {
        id: enemyId,
        x: center + stompEnemyOffsetX,
        y: ledgeY - enemyBounds.height,
        width: enemyBounds.width,
        height: enemyBounds.height,
        vx: fixtureEnemySpeedPxPerSec,
        minX: ledgeX,
        maxX: ledgeX + ledgeWidth,
        kind: "patrol",
      },
    ],
    pickups: [],
  };
}

/** Build a layout with a reachable Extra-Life pickup directly under a spike. */
function createExtraLifeFixture(
  platformId: number,
  pickupId: number,
  center: number,
): GeneratedBatch {
  const ledgeY = startBaselineY - blockHeightPx;
  return {
    platforms: [
      createFixturePlatform(platformId, "normal", center, blockHeightPx),
      createFixturePlatform(
        platformId + 1,
        "dangerous",
        center,
        extraLifeFixtureSpikeOffsetY,
      ),
    ],
    enemies: [],
    pickups: [
      {
        id: pickupId,
        x: Math.round(center - extraLifeBounds.width / 2),
        y: ledgeY - extraLifeBounds.height - extraLifeBounds.hoverOffsetPx,
        width: extraLifeBounds.width,
        height: extraLifeBounds.height,
      },
    ],
  };
}

/** Build two safe Normal ledges that drop in when the boss fixture clears. */
export function createBossFixtureUnlock(
  nextPlatform: (step: number, y: number) => Platform,
): GeneratedBatch {
  return {
    platforms: bossFixtureUnlockOffsets.map((step) =>
      nextPlatform(step, startBaselineY - step * blockHeightPx),
    ),
    enemies: [],
    pickups: [],
  };
}

/** Build a stationary Stage-1 Big Boss fixture offset right for safe start. */
function createBossFixture(enemyId: number, center: number): GeneratedBatch {
  const boss = createBigBoss(enemyId, startBaselineY, 1);
  return {
    platforms: [],
    enemies: [{ ...boss, x: center + bossFixtureOffsetX, vx: 0 }],
    pickups: [],
  };
}

/** Generate deterministic layouts strictly for gated browser-test fixtures. */
export function createFixtureBatch(
  fixture: FixtureMode,
  center: number,
  platformId: number,
  enemyId: number,
  pickupId: number,
): GeneratedBatch {
  if (fixture === "bouncy") {
    return {
      platforms: [
        createFixturePlatform(platformId, "bouncy", center, blockHeightPx),
      ],
      enemies: [],
      pickups: [],
    };
  }
  if (fixture === "dangerous") {
    return {
      platforms: [
        createFixturePlatform(
          platformId,
          "dangerous",
          center,
          dangerousFixtureOffsetY,
        ),
      ],
      enemies: [],
      pickups: [],
    };
  }
  if (fixture === "extraLife") {
    return createExtraLifeFixture(platformId, pickupId, center);
  }
  if (fixture === "boss") return createBossFixture(enemyId, center);
  return createStompFixture(platformId, enemyId, center);
}
