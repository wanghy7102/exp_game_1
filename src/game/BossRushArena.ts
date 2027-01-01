import {
  bossBigConfig,
  fixedStepSeconds,
  playableMaxX,
  playableMinX,
  playerBounds,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events } from "../events/types";
import {
  createBigBoss,
  createExtraLifePickup,
  createFullWidthFloor,
} from "./GeneratorEntities";

const waveDelaySeconds = 1.5;

/** Ticks between clearing a Boss Rush wave and spawning the next boss (1.5 s at 60 Hz). */
export const bossRushWaveDelayTicks = Math.round(
  waveDelaySeconds / fixedStepSeconds,
);

/** Horizontal margin from either tower wall when spawning a Boss Rush wave. */
export const bossRushWallMarginPx = 28;

const arenaFloorId = 0;
const firstWaveIndex = 1;
const centerDivisor = 2;

/**
 * Create a Boss Rush Stage-1 Big Boss on the far side opposite the player.
 * Boss Rush stores its 1-based wave index in `bossTier` (instead of Climb's block tier).
 * Wave 1 always spawns on the right so the player has clear reaction room.
 */
export function createBossRushBoss(
  id: number,
  wave: number,
  playerCenterX: number,
): Enemy {
  const base = createBigBoss(id, startBaselineY, wave);
  const spawnOnRight =
    wave === firstWaveIndex || playerCenterX < viewport.width / centerDivisor;
  const x = spawnOnRight
    ? playableMaxX - bossBigConfig.width - bossRushWallMarginPx
    : playableMinX + bossRushWallMarginPx;
  const vx = spawnOnRight
    ? -bossBigConfig.speedPxPerSec
    : bossBigConfig.speedPxPerSec;
  return { ...base, x: Math.round(x), vx };
}

/**
 * Endless single-arena Boss Rush controller.
 * Owns the full-width arena floor, spawns successive 3-stage boss waves clear
 * of the player, awards a centered Extra-Life Star on each clear, and waits
 * 90 ticks (1.5 s) before launching the next wave.
 */
export class BossRushArena {
  private active = false;
  private alive = true;
  private wave = firstWaveIndex;
  private pendingWaveTicks = 0;
  private nextBossId = 0;
  private nextPickupId = 0;
  private latestPlayerCenterX = viewport.width / centerDivisor;

  /** Subscribe to restart, player tracking, death, boss victory, and spawn ticks. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ mode, fixture }) =>
        this.reset(loop, mode === "bossRush" && fixture === undefined),
      ),
      loop.on("playerMoved", ({ x, width }) => {
        this.latestPlayerCenterX = x + width / centerDivisor;
      }),
      loop.on("playerSettled", ({ x }) => {
        this.latestPlayerCenterX = x + playerBounds.width / centerDivisor;
      }),
      loop.on("playerDied", () => {
        this.alive = false;
      }),
      loop.on("bossDefeated", ({ tierIndex, y }) =>
        this.onBossDefeated(loop, tierIndex, y),
      ),
      loop.on("spawn", () => this.stepWaveTimer(loop)),
    ]);
  }

  /** Activate or deactivate Boss Rush and emit the initial arena layout when active. */
  private reset(loop: EventLoop<Events>, enabled: boolean) {
    this.active = enabled;
    this.alive = true;
    this.wave = firstWaveIndex;
    this.pendingWaveTicks = 0;
    this.nextBossId = 0;
    this.nextPickupId = 0;
    this.latestPlayerCenterX = viewport.width / centerDivisor;
    if (!enabled) return;
    loop.emit({
      type: "platformsReset",
      platforms: [createFullWidthFloor(arenaFloorId, startBaselineY)],
    });
    loop.emit({
      type: "enemiesReset",
      enemies: [
        createBossRushBoss(
          this.nextBossId++,
          this.wave,
          this.latestPlayerCenterX,
        ),
      ],
    });
    loop.emit({ type: "pickupsReset", pickups: [] });
  }

  /** Award an Extra-Life Star and start the breather timer after clearing the active wave. */
  private onBossDefeated(
    loop: EventLoop<Events>,
    tierIndex: number,
    deckY: number,
  ) {
    if (!this.active || !this.alive || tierIndex !== this.wave) return;
    loop.emit({
      type: "pickupsAdded",
      pickups: [createExtraLifePickup(this.nextPickupId++, deckY)],
    });
    this.pendingWaveTicks = bossRushWaveDelayTicks;
  }

  /** Count down the inter-wave breather and spawn the next boss on the opposite side. */
  private stepWaveTimer(loop: EventLoop<Events>) {
    if (!this.active || !this.alive || this.pendingWaveTicks <= 0) return;
    this.pendingWaveTicks--;
    if (this.pendingWaveTicks > 0) return;
    this.wave++;
    loop.emit({
      type: "enemiesAdded",
      enemies: [
        createBossRushBoss(
          this.nextBossId++,
          this.wave,
          this.latestPlayerCenterX,
        ),
      ],
    });
  }
}
