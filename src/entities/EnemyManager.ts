import { cameraConfig, fixedStepSeconds, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events } from "../events/types";

/**
 * Owns active patrolling enemies, moving them within their host Normal platform
 * bounds, removing stomped enemies, and culling entries below the viewport.
 */
export class EnemyManager {
  private enemies: Enemy[] = [];
  private cameraBottom: number = viewport.height;
  private alive = true;

  /** Subscribe to enemy generation, movement, stomp removal, culling, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("enemiesReset", ({ enemies }) => {
        this.enemies = [...enemies];
        this.cameraBottom = viewport.height;
        this.alive = true;
      }),
      loop.on("enemiesAdded", ({ enemies }) => {
        this.enemies.push(...enemies);
      }),
      loop.on("cameraUpdated", ({ bottom }) => {
        this.cameraBottom = bottom;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("move", () => this.stepPatrols()),
      loop.on("enemyStomped", ({ enemyId }) => {
        this.enemies = this.enemies.filter((enemy) => enemy.id !== enemyId);
      }),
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
  }
}
