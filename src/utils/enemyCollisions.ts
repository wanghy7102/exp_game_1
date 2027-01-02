import { enemyBounds } from "../config";
import type { Enemy } from "../events/types";

export type EnemyContactKind = "stomp" | "underneath" | "hurt";

/** Classify an overlapping player-enemy contact as top stomp, safe underneath hit, or hurt. */
export function classifyEnemyContact(
  vy: number,
  prevY: number,
  prevBottom: number,
  enemy: Enemy,
): EnemyContactKind {
  // Rolling spiked wheels cannot be stomped or hit from underneath.
  if (enemy.kind === "roller") return "hurt";
  if (vy > 0 && prevBottom <= enemy.y + enemyBounds.stompTolerancePx) {
    return "stomp";
  }
  const underThreshold =
    enemy.y + enemy.height - enemyBounds.underneathHitTolerancePx;
  if (enemy.kind === "patrol" && vy < 0 && prevY >= underThreshold) {
    return "underneath";
  }
  return "hurt";
}

interface MutableEnemy {
  readonly id: number;
  x: number;
  readonly width: number;
  vx: number;
  readonly minX: number;
  readonly maxX: number;
}

/** Return negative speed pointing left without producing `-0` for stationary enemies. */
function bounceLeft(vx: number): number {
  return vx === 0 ? 0 : -Math.abs(vx);
}

/** Return positive speed pointing right. */
function bounceRight(vx: number): number {
  return Math.abs(vx);
}

/** Clamp an enemy's left edge within its host platform horizontal bounds. */
function clampEnemyX(x: number, enemy: MutableEnemy): number {
  const rightLimit = Math.max(enemy.minX, enemy.maxX - enemy.width);
  return Math.max(enemy.minX, Math.min(rightLimit, x));
}

/** Pass 1: bounce overlapping adjacent enemies apart by splitting overlap evenly. */
function splitMidpointOverlaps(items: readonly MutableEnemy[]) {
  for (let i = 0; i < items.length - 1; i++) {
    const left = items[i];
    const right = items[i + 1];
    if (!left || !right) continue;
    const overlap = left.x + left.width - right.x;
    if (overlap <= 0) continue;
    const half = overlap / 2;
    left.x = clampEnemyX(left.x - half, left);
    right.x = clampEnemyX(right.x + half, right);
    left.vx = bounceLeft(left.vx);
    right.vx = bounceRight(right.vx);
  }
}

/** Pass 2: sweep left-to-right from `minX` to push stacked enemies clear of the left wall. */
function sweepForward(items: readonly MutableEnemy[]) {
  const first = items[0];
  if (first) first.x = clampEnemyX(first.x, first);
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1];
    const curr = items[i];
    if (!prev || !curr) continue;
    const minCurrX = prev.x + prev.width;
    if (curr.x < minCurrX) {
      curr.x = clampEnemyX(minCurrX, curr);
      prev.vx = bounceLeft(prev.vx);
      curr.vx = bounceRight(curr.vx);
    }
  }
}

/** Pass 3: sweep right-to-left from `maxX` to push stacked enemies clear of the right wall. */
function sweepBackward(items: readonly MutableEnemy[]) {
  const last = items[items.length - 1];
  if (last) last.x = clampEnemyX(last.x, last);
  for (let i = items.length - 2; i >= 0; i--) {
    const curr = items[i];
    const next = items[i + 1];
    if (!curr || !next) continue;
    const maxCurrX = next.x - curr.width;
    if (curr.x > maxCurrX) {
      curr.x = clampEnemyX(maxCurrX, curr);
      curr.vx = bounceLeft(curr.vx);
      next.vx = bounceRight(next.vx);
    }
  }
}

/**
 * Separate and bounce colliding enemies sharing one deck (`y + height`).
 * Uses three deterministic sweeps so enemies stay non-overlapping inside host walls.
 * Assumes enemies share `[minX, maxX]` and `sum(widths) <= maxX - minX`.
 */
function resolveDeckGroup(items: MutableEnemy[]) {
  items.sort((a, b) => a.x + a.width / 2 - (b.x + b.width / 2) || a.id - b.id);
  splitMidpointOverlaps(items);
  sweepForward(items);
  sweepBackward(items);
}

/**
 * Prevent enemies sharing the same horizontal deck (`y + height`) from passing
 * through each other. Returns a new array preserving the original input order.
 */
export function resolveEnemyCollisions(enemies: readonly Enemy[]): Enemy[] {
  if (enemies.length < 2) return [...enemies];
  const entries: MutableEnemy[] = enemies.map((enemy) => ({
    id: enemy.id,
    x: enemy.x,
    width: enemy.width,
    vx: enemy.vx,
    minX: enemy.minX,
    maxX: enemy.maxX,
  }));
  const byDeck = new Map<number, MutableEnemy[]>();
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    const entry = entries[i];
    // Rollers travel independently across decks and pass through patrols.
    if (!enemy || !entry || enemy.kind === "roller") continue;
    const deckY = enemy.y + enemy.height;
    const group = byDeck.get(deckY);
    if (group) group.push(entry);
    else byDeck.set(deckY, [entry]);
  }
  for (const group of byDeck.values()) {
    if (group.length >= 2) resolveDeckGroup(group);
  }
  return enemies.map((enemy, index) => {
    const entry = entries[index];
    if (!entry) return enemy;
    return entry.x === enemy.x && entry.vx === enemy.vx
      ? enemy
      : { ...enemy, x: entry.x, vx: entry.vx };
  });
}
