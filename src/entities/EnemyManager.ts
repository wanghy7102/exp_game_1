import {
  cameraConfig,
  fixedStepSeconds,
  rollerConfig,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, Platform } from "../events/types";
import { buildSplitChildren, computeStompDamage } from "../utils/bossSplit";
import { resolveEnemyCollisions } from "../utils/enemyCollisions";
import {
  createRollerEnemy,
  createRollerRng,
  hasVisibleFullWidthPlatform,
  nextRollerCooldown,
  stepRollerEnemy,
} from "../utils/rollerMotion";

const initialSplitId = 1_000_000;
const initialRollerId = 2_000_000;

/**
 * Owns active patrolling, boss, and rolling enemies, moving them within their
 * bounds, tracking boss HP and splits, spawning Climb rollers, and culling entries.
 */
export class EnemyManager {
  private enemies: Enemy[] = [];
  private platforms: readonly Platform[] = [];
  private cameraTop = 0;
  private cameraBottom: number = viewport.height;
  private score = 0;
  private alive = true;
  private nextSplitId = initialSplitId;
  private nextRollerId = initialRollerId;
  private rollerEnabled = false;
  private rollerCooldownTicks: number = rollerConfig.initialSpawnDelayTicks;
  private rollerRng = createRollerRng(1);

  /** Subscribe to enemy generation, movement, stomp handling, culling, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      this.subscribeWorldState(loop),
      loop.on("bossActivated", ({ enemyId, vx }) => {
        this.enemies = this.enemies.map((enemy) =>
          enemy.id === enemyId && enemy.vx === 0 ? { ...enemy, vx } : enemy,
        );
        loop.emit({ type: "enemiesSnapshot", enemies: [...this.enemies] });
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("move", () => this.stepEnemies()),
      loop.on("enemyStomped", ({ enemyId, fastFalling }) =>
        this.handleStomp(loop, enemyId, Boolean(fastFalling)),
      ),
      loop.on("spawn", () => this.handleSpawn(loop)),
      loop.on("render", () =>
        loop.emit({ type: "renderEnemies", enemies: this.enemies }),
      ),
    ]);
  }

  /** Subscribe to restart, enemy/platform snapshots, camera bounds, and climb score. */
  private subscribeWorldState(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ seed, fixture, mode }) => {
        this.rollerEnabled = mode !== "bossRush" && fixture === undefined;
        this.rollerRng = createRollerRng(seed);
        this.rollerCooldownTicks = rollerConfig.initialSpawnDelayTicks;
        this.nextRollerId = initialRollerId;
        this.score = 0;
        this.cameraTop = 0;
        this.cameraBottom = viewport.height;
        this.alive = true;
      }),
      loop.on("enemiesReset", ({ enemies }) => {
        this.enemies = [...enemies];
        this.nextSplitId = initialSplitId;
      }),
      loop.on("enemiesAdded", ({ enemies }) => {
        this.enemies.push(...enemies);
        loop.emit({ type: "enemiesSnapshot", enemies: [...this.enemies] });
      }),
      loop.on("platformsReset", ({ platforms }) => {
        this.platforms = platforms;
      }),
      loop.on("platformsSnapshot", ({ platforms }) => {
        this.platforms = platforms;
      }),
      loop.on("cameraUpdated", ({ top, bottom }) => {
        this.cameraTop = top;
        this.cameraBottom = bottom;
      }),
      loop.on("scoreUpdated", ({ score }) => {
        this.score = score;
      }),
    ]);
  }

  /** Cull expired enemies below the viewport, spawn Climb rollers, and publish a snapshot. */
  private handleSpawn(loop: EventLoop<Events>) {
    const patrolCullLimit = this.cameraBottom + cameraConfig.cullBelowPx;
    this.enemies = this.enemies.filter((enemy) =>
      enemy.kind === "roller"
        ? enemy.y <= this.cameraBottom
        : enemy.y <= patrolCullLimit,
    );
    this.maybeSpawnRoller();
    loop.emit({ type: "enemiesSnapshot", enemies: this.enemies });
  }

  /** Spawn a rolling spiked wheel in Climb mode outside Boss Arenas once unlocked. */
  private maybeSpawnRoller() {
    if (
      !this.alive ||
      !this.rollerEnabled ||
      this.score < rollerConfig.unlockBlock
    )
      return;
    const paused =
      this.enemies.some((e) => e.bossTier !== undefined) ||
      hasVisibleFullWidthPlatform(
        this.platforms,
        this.cameraTop,
        this.cameraBottom,
      );
    if (paused) {
      this.rollerCooldownTicks = Math.max(
        this.rollerCooldownTicks,
        rollerConfig.initialSpawnDelayTicks,
      );
      return;
    }
    const activeRollers = this.enemies.filter(
      (e) => e.kind === "roller",
    ).length;
    if (activeRollers >= rollerConfig.maxActive) return;
    if (--this.rollerCooldownTicks > 0) return;
    this.enemies.push(
      createRollerEnemy(this.nextRollerId++, this.cameraTop, this.rollerRng),
    );
    this.rollerCooldownTicks = nextRollerCooldown(this.rollerRng);
  }

  /** Apply stomp damage, split defeated bosses, and emit bossDefeated on wave clear. */
  private handleStomp(
    loop: EventLoop<Events>,
    enemyId: number,
    fastFalling: boolean,
  ) {
    const target = this.enemies.find((enemy) => enemy.id === enemyId);
    if (!target || target.kind === "roller") return;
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

  /** Advance rollers across decks and walls, and patrol/boss enemies within host bounds. */
  private stepEnemies() {
    if (!this.alive) return;
    this.enemies = resolveEnemyCollisions(
      this.enemies.map((enemy) => this.stepSingleEnemy(enemy)),
    );
  }

  /** Advance one enemy by a single fixed tick according to its kind. */
  private stepSingleEnemy(enemy: Enemy): Enemy {
    if (enemy.kind === "roller") return stepRollerEnemy(enemy, this.platforms);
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
  }
}
