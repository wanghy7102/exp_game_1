import { bossBigConfig, bossMidConfig, enemyBounds } from "../config";
import type { Enemy, EnemyKind } from "../events/types";

/** Compute stomp damage for an enemy kind and whether the player is fast-falling. */
export function computeStompDamage(
  kind: EnemyKind,
  fastFalling: boolean,
): number {
  if (kind === "bossBig") {
    return fastFalling
      ? bossBigConfig.fastFallStompDamage
      : bossBigConfig.normalStompDamage;
  }
  if (kind === "bossMid") {
    return fastFalling
      ? bossMidConfig.fastFallStompDamage
      : bossMidConfig.normalStompDamage;
  }
  return 1;
}

/** Clamp a spawned split enemy horizontally inside its host deck limits. */
function clampSpawnX(
  centerX: number,
  width: number,
  minX: number,
  maxX: number,
): number {
  const maxSpawnX = Math.max(minX, maxX - width);
  return Math.round(Math.max(minX, Math.min(maxSpawnX, centerX - width / 2)));
}

interface SplitSpec {
  readonly kind: EnemyKind;
  readonly width: number;
  readonly height: number;
  readonly hp: number;
  readonly offsets: readonly number[];
  readonly speeds: readonly number[];
}

/** Build one split wave of children clamped inside the parent's host deck. */
function spawnSplitWave(
  parent: Enemy,
  spec: SplitSpec,
  allocId: () => number,
): Enemy[] {
  const deckY = parent.y + parent.height;
  const centerX = parent.x + parent.width / 2;
  return spec.offsets.map((offset, index) => ({
    id: allocId(),
    x: clampSpawnX(centerX + offset, spec.width, parent.minX, parent.maxX),
    y: deckY - spec.height,
    width: spec.width,
    height: spec.height,
    vx: spec.speeds[index] ?? spec.speeds[0] ?? 0,
    minX: parent.minX,
    maxX: parent.maxX,
    kind: spec.kind,
    hp: spec.hp,
    maxHp: spec.hp,
    bossTier: parent.bossTier,
  }));
}

/** Resolve a valid Stage-2 `bossMid` HP override, falling back to base config HP. */
function resolveMidSplitHp(splitHp?: number): number {
  return splitHp !== undefined && Number.isFinite(splitHp)
    ? Math.max(1, Math.floor(splitHp))
    : bossMidConfig.hp;
}

/** Build the split children spawned when a bossBig (3) or bossMid (2) is defeated. */
export function buildSplitChildren(
  parent: Enemy,
  allocId: () => number,
): Enemy[] {
  if (parent.kind === "bossBig") {
    return spawnSplitWave(
      parent,
      {
        kind: "bossMid",
        width: bossMidConfig.width,
        height: bossMidConfig.height,
        hp: resolveMidSplitHp(parent.splitHp),
        offsets: [-bossBigConfig.splitSpreadPx, 0, bossBigConfig.splitSpreadPx],
        speeds: [
          -bossMidConfig.speedPxPerSec,
          bossMidConfig.midCenterSpeedPxPerSec,
          bossMidConfig.speedPxPerSec,
        ],
      },
      allocId,
    );
  }
  if (parent.kind === "bossMid") {
    const spec: SplitSpec = {
      kind: "patrol",
      width: enemyBounds.width,
      height: enemyBounds.height,
      hp: 1,
      offsets: [-bossMidConfig.splitSpreadPx, bossMidConfig.splitSpreadPx],
      speeds: [
        -bossMidConfig.minionSpeedPxPerSec,
        bossMidConfig.minionSpeedPxPerSec,
      ],
    };
    return spawnSplitWave(parent, spec, allocId);
  }
  return [];
}
