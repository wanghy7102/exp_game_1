import {
  blockHeightPx,
  bossBigConfig,
  bossMidConfig,
  bossRushHpScaling,
  platformDefaults,
  playableMaxX,
  playerBounds,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, Platform } from "../events/types";
import {
  computeDropLayers,
  createBigBoss,
  createFullWidthFloor,
} from "./GeneratorEntities";

/** Number of centered climbing blocks forming the ladder between Boss Rush arenas. */
export const bossRushLadderBlocks = 4;

/** Total vertical block spacing between consecutive Boss Rush arena decks (`4` ladder + `1` deck). */
export const bossRushArenaStepBlocks = bossRushLadderBlocks + 1;

/** Horizontal margin from the right tower wall when spawning a Boss Rush boss. */
export const bossRushWallMarginPx = 28;

const firstWaveIndex = 1;
const centerDivisor = 2;

/** Convert a 1-based Boss Rush wave input into a safe non-negative wave offset. */
function toWaveOffset(wave: number): number {
  const safeWave = Number.isFinite(wave) ? Math.floor(wave) : firstWaveIndex;
  return Math.max(0, safeWave - firstWaveIndex);
}

/** Compute the 1-based Boss Rush wave's Stage-1 `bossBig` HP (Wave 1 starts at base HP). */
export function bossRushBigHp(wave: number): number {
  return bossBigConfig.hp + toWaveOffset(wave) * bossRushHpScaling.bigHpPerWave;
}

/** Compute the 1-based Boss Rush wave's Stage-2 `bossMid` HP (gains +1 every 2 waves). */
export function bossRushMidHp(wave: number): number {
  return (
    bossMidConfig.hp +
    Math.floor(toWaveOffset(wave) / bossRushHpScaling.midHpWaveInterval) *
      bossRushHpScaling.midHpStep
  );
}

/**
 * Create a Boss Rush Stage-1 Big Boss on the right side of an arena deck.
 * Boss Rush stores its 1-based wave index in `bossTier` (instead of Climb's block tier).
 * Later arena bosses spawn stationary (`vx = 0`) until the player reaches the arena.
 */
export function createBossRushBoss(
  id: number,
  wave: number,
  arenaY: number,
  moving: boolean,
): Enemy {
  const base = createBigBoss(id, arenaY, wave);
  const hp = bossRushBigHp(wave);
  const splitHp = bossRushMidHp(wave);
  const x = Math.round(
    playableMaxX - bossBigConfig.width - bossRushWallMarginPx,
  );
  const vx = moving ? -bossBigConfig.speedPxPerSec : 0;
  return { ...base, x, vx, hp, maxHp: hp, splitHp };
}

/** Build the 4 centered Normal ladder platforms leading up from baseArenaY to the next arena. */
function createBossRushLadder(
  allocId: () => number,
  baseArenaY: number,
): Platform[] {
  const x = Math.round((viewport.width - platformDefaults.normalWidth) / 2);
  const ladder: Platform[] = [];
  for (let step = 1; step <= bossRushLadderBlocks; step++) {
    ladder.push({
      id: allocId(),
      x,
      y: baseArenaY - step * blockHeightPx,
      width: platformDefaults.normalWidth,
      height: platformDefaults.height,
      kind: "normal",
    });
  }
  return ladder;
}

/**
 * Endless ascending Boss Rush controller.
 * Replaces star pickups with a 4-block vertical ladder up to each new full-width
 * arena deck where the next 3-stage boss waits until the player lands or stomps it.
 */
export class BossRushArena {
  private active = false;
  private alive = true;
  private wave = firstWaveIndex;
  private currentArenaY = startBaselineY;
  private nextPlatformId = 0;
  private nextBossId = 0;
  private latestPlayerCenterX = viewport.width / centerDivisor;
  private pendingArenaId: number | null = null;
  private pendingArenaY: number | null = null;
  private pendingBossId: number | null = null;
  private pendingBossCenterX = 0;

  /** Subscribe to restart, player position, arrival triggers, death, and boss victory. */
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
      loop.on("bossDefeated", ({ tierIndex }) =>
        this.onBossDefeated(loop, tierIndex),
      ),
      loop.on("playerLanded", ({ platformId }) => {
        if (platformId === this.pendingArenaId) this.activateNextArena(loop);
      }),
      loop.on("enemyStomped", ({ enemyId }) => {
        if (enemyId === this.pendingBossId) this.activateNextArena(loop);
      }),
    ]);
  }

  /** Activate or deactivate Boss Rush and emit the initial Wave 1 arena when active. */
  private reset(loop: EventLoop<Events>, enabled: boolean) {
    this.active = enabled;
    this.alive = true;
    this.wave = firstWaveIndex;
    this.currentArenaY = startBaselineY;
    this.nextPlatformId = 0;
    this.nextBossId = 0;
    this.latestPlayerCenterX = viewport.width / centerDivisor;
    this.pendingArenaId = null;
    this.pendingArenaY = null;
    this.pendingBossId = null;
    this.pendingBossCenterX = 0;
    if (!enabled) return;
    loop.emit({
      type: "platformsReset",
      platforms: [createFullWidthFloor(this.nextPlatformId++, startBaselineY)],
    });
    loop.emit({
      type: "enemiesReset",
      enemies: [
        createBossRushBoss(this.nextBossId++, this.wave, startBaselineY, true),
      ],
    });
    loop.emit({ type: "pickupsReset", pickups: [] });
  }

  /** Drop a 4-block ladder, the next full-width arena deck, and a waiting boss after a clear. */
  private onBossDefeated(loop: EventLoop<Events>, tierIndex: number) {
    if (
      !this.active ||
      !this.alive ||
      tierIndex !== this.wave ||
      this.pendingArenaId !== null
    ) {
      return;
    }
    const ladder = createBossRushLadder(
      () => this.nextPlatformId++,
      this.currentArenaY,
    );
    const nextArenaY =
      this.currentArenaY - bossRushArenaStepBlocks * blockHeightPx;
    const nextArena = createFullWidthFloor(this.nextPlatformId++, nextArenaY);
    const nextBoss = createBossRushBoss(
      this.nextBossId++,
      this.wave + 1,
      nextArenaY,
      false,
    );
    this.pendingArenaId = nextArena.id;
    this.pendingArenaY = nextArenaY;
    this.pendingBossId = nextBoss.id;
    this.pendingBossCenterX = nextBoss.x + nextBoss.width / centerDivisor;
    const added = [...ladder, nextArena];
    loop.emit({ type: "platformsAdded", platforms: added });
    loop.emit({
      type: "platformsDropped",
      platformIds: added.map((platform) => platform.id),
      platformLayers: computeDropLayers(added),
    });
    loop.emit({ type: "bossRushArenaUnlocked", arenaY: nextArenaY });
    loop.emit({ type: "enemiesAdded", enemies: [nextBoss] });
  }

  /** Advance wave state, glide the camera to the new arena, and wake its waiting boss. */
  private activateNextArena(loop: EventLoop<Events>) {
    if (
      !this.active ||
      !this.alive ||
      this.pendingArenaY === null ||
      this.pendingBossId === null
    ) {
      return;
    }
    this.wave++;
    this.currentArenaY = this.pendingArenaY;
    const bossId = this.pendingBossId;
    const vx =
      this.latestPlayerCenterX > this.pendingBossCenterX
        ? bossBigConfig.speedPxPerSec
        : -bossBigConfig.speedPxPerSec;
    this.pendingArenaId = null;
    this.pendingArenaY = null;
    this.pendingBossId = null;
    loop.emit({ type: "bossRushArenaEntered", arenaY: this.currentArenaY });
    loop.emit({ type: "bossActivated", enemyId: bossId, vx });
  }
}
