import {
  blockHeightPx,
  enemyBounds,
  platformDefaults,
  startBaselineY,
} from "../config";
import type { Enemy, FixtureMode, Platform } from "../events/types";

const dangerousFixtureOffsetY = 56;
const fixtureEnemySpeedPxPerSec = 0;
const stompLedgeOffsetX = 12;
const stompLedgeExtraWidth = 44;
const stompEnemyOffsetX = 34;

export interface GeneratedBatch {
  readonly platforms: Platform[];
  readonly enemies: Enemy[];
}

/** Build a single centered fixture platform above the starting baseline. */
function createFixturePlatform(
  id: number,
  kind: "bouncy" | "dangerous",
  center: number,
  offsetY: number,
): Platform {
  const width =
    kind === "bouncy"
      ? platformDefaults.bouncyWidth
      : platformDefaults.dangerousWidth;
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
  };
}

/** Generate deterministic layouts strictly for gated browser-test fixtures. */
export function createFixtureBatch(
  fixture: FixtureMode,
  center: number,
  platformId: number,
  enemyId: number,
): GeneratedBatch {
  if (fixture === "bouncy") {
    return {
      platforms: [
        createFixturePlatform(platformId, "bouncy", center, blockHeightPx),
      ],
      enemies: [],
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
    };
  }
  return createStompFixture(platformId, enemyId, center);
}
