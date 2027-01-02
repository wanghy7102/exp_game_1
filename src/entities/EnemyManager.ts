import {
  bossBigConfig,
  bossMidConfig,
  cameraConfig,
  enemyBounds,
  fixedStepSeconds,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, EnemyKind, Events } from "../events/types";
import { resolveEnemyCollisions } from "../utils/enemyCollisions";

const initialSplitId = 1_000_000;

/** Compute stomp damage for an enemy kind and whether the player is fast-falling. */
function computeStompDamage(kind: EnemyKind, fastFalling: boolean): number {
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
function buildSplitChildren(parent: Enemy, allocId: () => number): Enemy[] {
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
    return spawnSplitWave(
      parent,
      {
        kind: "patrol",
        width: enemyBounds.width,
        height: enemyBounds.height,
        hp: 1,
        offsets: [-bossMidConfig.splitSpreadPx, bossMidConfig.splitSpreadPx],
        speeds: [
          -bossMidConfig.minionSpeedPxPerSec,
          bossMidConfig.minionSpeedPxPerSec,
        ],
      },
      allocId,
    );
  }
  return [];
}

/**
 * Owns active patrolling and boss enemies, moving them within their host deck
 * bounds, tracking boss HP and splits, emitting bossDefeated, and culling entries.
 */
export class EnemyManager {
  private enemies: Enemy[] = [];
  private cameraBottom: number = viewport.height;
  private alive = true;
  private nextSplitId = initialSplitId;

  /** Subscribe to enemy generation, movement, stomp handling, culling, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("enemiesReset", ({ enemies }) => {
        this.enemies = [...enemies];
        this.cameraBottom = viewport.height;
        this.alive = true;
        this.nextSplitId = initialSplitId;
      }),
      loop.on("enemiesAdded", ({ enemies }) => {
        this.enemies.push(...enemies);
        loop.emit({ type: "enemiesSnapshot", enemies: [...this.enemies] });
      }),
      loop.on("bossActivated", ({ enemyId, vx }) => {
        this.enemies = this.enemies.map((enemy) =>
          enemy.id === enemyId && enemy.vx === 0 ? { ...enemy, vx } : enemy,
        );
        loop.emit({ type: "enemiesSnapshot", enemies: [...this.enemies] });
      }),
      loop.on("cameraUpdated", ({ bottom }) => {
        this.cameraBottom = bottom;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("move", () => this.stepPatrols()),
      loop.on("enemyStomped", ({ enemyId, fastFalling }) =>
        this.handleStomp(loop, enemyId, Boolean(fastFalling)),
      ),
      loop.on("spawn", () => {
        const cullLimit = this.cameraBottom + cameraConfig.cullBelowPx;
        this.enemies = this.enemies.filter((enemy) => enemy.y <= cullLimit);
        loop.emit({ type: "enemiesSnapshot", enemies: this.enemies });
      }),
      loop.on("render", () =>
        loop.emit({ type: "renderEnemies", enemies: this.enemies }),
      ),
    ]);
  }

  /** Apply stomp damage, split defeated bosses, and emit bossDefeated on wave clear. */
  private handleStomp(
    loop: EventLoop<Events>,
    enemyId: number,
    fastFalling: boolean,
  ) {
    const target = this.enemies.find((enemy) => enemy.id === enemyId);
    if (!target) return;
    const damage = computeStompDamage(target.kind, fastFalling);
    const remainingHp = (target.hp ?? 1) - damage;
    if (remainingHp > 0) {
      this.enemies = this.enemies.map((enemy) =>
        enemy.id === enemyId ? { ...enemy, hp: remainingHp } : enemy,
      );
      return;
    }
    const children = buildSplitChildren(target, () => this.nextSplitId++);
    this.enemies = this.enemies.filter((enemy) => enemy.id !== enemyId);
    this.enemies.push(...children);
    if (children.length > 0) {
      this.enemies = resolveEnemyCollisions(this.enemies);
    }
    const tier = target.bossTier;
    if (tier === undefined) return;
    const stillAlive = this.enemies.some((enemy) => enemy.bossTier === tier);
    if (!stillAlive) {
      loop.emit({
        type: "bossDefeated",
        tierIndex: tier,
        y: target.y + target.height,
      });
    }
  }

  /** Advance each enemy horizontally, reversing direction at platform or wall edges. */
  private stepPatrols() {
    if (!this.alive) return;
    this.enemies = this.enemies.map((enemy) => {
      const rightLimit = enemy.maxX - enemy.width;
      if (rightLimit <= enemy.minX) return enemy;
      let nextX = enemy.x + enemy.vx * fixedStepSeconds;
      let nextVx = enemy.vx;
      if (nextX <= enemy.minX) {
        nextX = enemy.minX;
        nextVx = Math.abs(enemy.vx);
      } else if (nextX >= rightLimit) {
        nextX = rightLimit;
        nextVx = -Math.abs(enemy.vx);
      }
      return { ...enemy, x: nextX, vx: nextVx };
    });
    this.enemies = resolveEnemyCollisions(this.enemies);
  }
}
