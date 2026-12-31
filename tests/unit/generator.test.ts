import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  extraLifeBounds,
  extraLifeIntervalBlocks,
  platformDefaults,
  playableMaxX,
  playableMinX,
  startBaselineY,
  viewport,
} from "../../src/config";
import { EventLoop } from "../../src/events/EventLoop";
import type {
  Enemy,
  Events,
  ExtraLifePickup,
  Platform,
} from "../../src/events/types";
import {
  bossApproachClearanceTiers,
  bouncyClearanceTiers,
  bouncyColumnMarginPx,
  maxHorizontalDeltaPx,
  PlatformGenerator,
} from "../../src/game/PlatformGenerator";

/**
 * Generate platforms, enemies, and pickups for a seed up to the target camera height.
 * When `clearBosses` is true, automatically emits `bossDefeated` for each newly spawned
 * boss deck so invariants can be verified across multiple 5-block boss arenas.
 */
function generateForSeed(
  seed: number,
  cameraTop = -1920,
  clearBosses = false,
): { platforms: Platform[]; enemies: Enemy[]; pickups: ExtraLifePickup[] } {
  const loop = new EventLoop<Events>();
  new PlatformGenerator().connect(loop);
  const platforms: Platform[] = [];
  const enemies: Enemy[] = [];
  const pickups: ExtraLifePickup[] = [];
  const pendingBosses: Array<{ tierIndex: number; y: number }> = [];
  const trackBosses = (added: readonly Enemy[]) => {
    for (const enemy of added) {
      if (enemy.kind === "bossBig" && enemy.bossTier !== undefined) {
        pendingBosses.push({
          tierIndex: enemy.bossTier,
          y: enemy.y + enemy.height,
        });
      }
    }
  };
  loop.on("platformsReset", (e) => platforms.push(...e.platforms));
  loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
  loop.on("enemiesReset", (e) => {
    enemies.push(...e.enemies);
    trackBosses(e.enemies);
  });
  loop.on("enemiesAdded", (e) => {
    enemies.push(...e.enemies);
    trackBosses(e.enemies);
  });
  loop.on("pickupsReset", (e) => pickups.push(...e.pickups));
  loop.on("pickupsAdded", (e) => pickups.push(...e.pickups));
  loop.emit({ type: "restart", seed });
  loop.emit({
    type: "cameraUpdated",
    top: cameraTop,
    bottom: cameraTop + viewport.height,
  });
  loop.emit({ type: "spawn" });
  while (clearBosses && pendingBosses.length > 0) {
    const boss = pendingBosses.shift();
    if (!boss) break;
    loop.emit({ type: "bossDefeated", ...boss });
  }
  return { platforms, enemies, pickups };
}

describe("PlatformGenerator", () => {
  it("replays identical platforms and enemies deterministically from the same seed", () => {
    const first = generateForSeed(42, -1920, true);
    const second = generateForSeed(42, -1920, true);
    expect(second).toEqual(first);
  });

  it("creates a starting floor spanning the playable inner wall bounds", () => {
    const { platforms } = generateForSeed(7, 0);
    expect(platforms[0]).toEqual({
      id: 0,
      x: playableMinX,
      y: startBaselineY,
      width: playableMaxX - playableMinX,
      height: platformDefaults.height,
      kind: "normal",
    });
  });

  it("maintains safe reachability, hazard clearance, and host-platform enemy rules across 100 seeds", () => {
    let sawBouncy = false;
    let sawStandardNormal = false;
    let sawLongNormal = false;
    let sawDangerous = false;
    let patrolCount = 0;
    let bossCount = 0;
    const fullWidth = playableMaxX - playableMinX;

    for (let seed = 1; seed <= 100; seed++) {
      const { platforms, enemies, pickups } = generateForSeed(
        seed,
        -1920,
        true,
      );
      const safe = platforms
        .filter((p) => p.kind !== "dangerous")
        .sort((a, b) => b.y - a.y);
      const hazards = platforms.filter((p) => p.kind === "dangerous");

      expect(safe.length).toBeGreaterThan(20);
      for (const p of platforms) {
        expect(p.x).toBeGreaterThanOrEqual(playableMinX);
        expect(p.x + p.width).toBeLessThanOrEqual(playableMaxX);
        if (p.kind === "bouncy") sawBouncy = true;
        if (p.kind === "normal" && p.y < startBaselineY) {
          const tier = Math.round((startBaselineY - p.y) / blockHeightPx);
          const isBossDeck = tier > 0 && tier % extraLifeIntervalBlocks === 0;
          if (isBossDeck) {
            expect(p.width).toBe(fullWidth);
            continue;
          }
          const isStandard = p.width === platformDefaults.normalWidth;
          const isLong =
            p.width >= platformDefaults.longNormalMinWidth &&
            p.width <= platformDefaults.longNormalMaxWidth;
          expect(isStandard || isLong).toBe(true);
          if (isStandard) sawStandardNormal = true;
          if (isLong) sawLongNormal = true;
        }
      }

      for (let i = 1; i < safe.length; i++) {
        const prev = safe[i - 1];
        const curr = safe[i];
        if (!prev || !curr) throw new Error("Expected consecutive safe tiers");
        expect(prev.y - curr.y).toBe(blockHeightPx);
        if (i >= 2 && curr.width < fullWidth && prev.width < fullWidth) {
          const prevCenter = prev.x + prev.width / 2;
          const currCenter = curr.x + curr.width / 2;
          // +1 px tolerance accounts for Math.round() on platform x positions.
          expect(Math.abs(currCenter - prevCenter)).toBeLessThanOrEqual(
            maxHorizontalDeltaPx + 1,
          );
        }
      }

      for (const hazard of hazards) {
        sawDangerous = true;
        const hostSafe = safe.find((p) => p.y === hazard.y);
        expect(hostSafe).toBeDefined();
        if (!hostSafe) continue;
        const gap = Math.max(
          hostSafe.x - (hazard.x + hazard.width),
          hazard.x - (hostSafe.x + hostSafe.width),
        );
        expect(gap).toBeGreaterThanOrEqual(platformDefaults.hazardClearancePx);
      }

      const patrolEnemies: Enemy[] = [];
      const bossDecks: Array<{ x: number; width: number; y: number }> = [];
      for (const enemy of enemies) {
        if (enemy.kind === "bossBig") {
          bossCount++;
          expect(enemy.bossTier).toBeDefined();
          expect((enemy.bossTier ?? -1) % extraLifeIntervalBlocks).toBe(0);
          const deck = safe.find(
            (p) =>
              p.kind === "normal" &&
              p.width === fullWidth &&
              p.y === enemy.y + enemy.height,
          );
          expect(deck).toBeDefined();
          if (deck) bossDecks.push({ x: deck.x, width: deck.width, y: deck.y });
        } else {
          expect(enemy.kind).toBe("patrol");
          patrolCount++;
          patrolEnemies.push(enemy);
          const host = safe.find(
            (p) =>
              p.kind === "normal" &&
              p.y === enemy.y + enemy.height &&
              enemy.minX === p.x &&
              enemy.maxX === p.x + p.width,
          );
          expect(host).toBeDefined();
        }
      }

      // Ensure no Bouncy platform sits underneath Dangerous or patrol-bearing blocks
      // (4 tiers) or within the 3-tier approach beneath any boss arena deck.
      const bouncyPads = platforms.filter((p) => p.kind === "bouncy");
      const enemyHosts = patrolEnemies.map((e) => ({
        x: e.minX,
        width: e.maxX - e.minX,
        y: e.y + e.height,
      }));
      const maxClearancePx = bouncyClearanceTiers * blockHeightPx;
      const bossClearancePx = bossApproachClearanceTiers * blockHeightPx;
      for (const pad of bouncyPads) {
        const minX = pad.x - bouncyColumnMarginPx;
        const maxX = pad.x + pad.width + bouncyColumnMarginPx;
        for (const obstacle of [...hazards, ...enemyHosts]) {
          const verticalDelta = pad.y - obstacle.y;
          const withinVertical =
            verticalDelta >= blockHeightPx && verticalDelta <= maxClearancePx;
          const overlapsHorizontal =
            obstacle.x < maxX && obstacle.x + obstacle.width > minX;
          expect(withinVertical && overlapsHorizontal).toBe(false);
        }
        for (const deck of bossDecks) {
          const verticalDelta = pad.y - deck.y;
          const withinApproach =
            verticalDelta >= blockHeightPx && verticalDelta <= bossClearancePx;
          expect(withinApproach).toBe(false);
        }
      }

      // Every multiple-of-interval tier up to the highest generated tier has a boss deck & star.
      const highestTier = Math.round(
        (startBaselineY - (safe[safe.length - 1]?.y ?? startBaselineY)) /
          blockHeightPx,
      );
      const expectedBossCount = Math.floor(
        highestTier / extraLifeIntervalBlocks,
      );
      expect(bossDecks).toHaveLength(expectedBossCount);
      expect(pickups).toHaveLength(expectedBossCount);
      for (const deck of bossDecks) {
        const expectedStarY =
          deck.y - extraLifeBounds.height - extraLifeBounds.hoverOffsetPx;
        expect(pickups).toContainEqual(
          expect.objectContaining({
            x: Math.round((viewport.width - extraLifeBounds.width) / 2),
            y: expectedStarY,
          }),
        );
      }
    }
    expect(sawBouncy).toBe(true);
    expect(sawStandardNormal).toBe(true);
    expect(sawLongNormal).toBe(true);
    expect(sawDangerous).toBe(true);
    expect(patrolCount).toBeGreaterThan(0);
    expect(bossCount).toBeGreaterThan(0);
  });

  it("matches single-shot output when spawning incrementally across camera chunks", () => {
    const single = generateForSeed(42, -1920, true);
    const loop = new EventLoop<Events>();
    new PlatformGenerator().connect(loop);
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    const pickups: ExtraLifePickup[] = [];
    const pendingBosses: Array<{ tierIndex: number; y: number }> = [];
    const trackBosses = (added: readonly Enemy[]) => {
      for (const enemy of added) {
        if (enemy.kind === "bossBig" && enemy.bossTier !== undefined) {
          pendingBosses.push({
            tierIndex: enemy.bossTier,
            y: enemy.y + enemy.height,
          });
        }
      }
    };
    loop.on("platformsReset", (e) => platforms.push(...e.platforms));
    loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
    loop.on("enemiesReset", (e) => {
      enemies.push(...e.enemies);
      trackBosses(e.enemies);
    });
    loop.on("enemiesAdded", (e) => {
      enemies.push(...e.enemies);
      trackBosses(e.enemies);
    });
    loop.on("pickupsReset", (e) => pickups.push(...e.pickups));
    loop.on("pickupsAdded", (e) => pickups.push(...e.pickups));
    loop.emit({ type: "restart", seed: 42 });
    for (const top of [-256, -640, -1024, -1408, -1920]) {
      loop.emit({ type: "cameraUpdated", top, bottom: top + viewport.height });
      loop.emit({ type: "spawn" });
      while (pendingBosses.length > 0) {
        const boss = pendingBosses.shift();
        if (!boss) break;
        loop.emit({ type: "bossDefeated", ...boss });
      }
    }
    expect({ platforms, enemies, pickups }).toEqual(single);
  });

  it("clears recentBouncy tracking across restarts on the same generator instance", () => {
    const loop = new EventLoop<Events>();
    new PlatformGenerator().connect(loop);
    let platforms: Platform[] = [];
    let enemies: Enemy[] = [];
    let pickups: ExtraLifePickup[] = [];
    loop.on("platformsReset", (e) => {
      platforms = [...e.platforms];
    });
    loop.on("enemiesReset", (e) => {
      enemies = [...e.enemies];
    });
    loop.on("pickupsReset", (e) => {
      pickups = [...e.pickups];
    });
    loop.emit({ type: "restart", seed: 99 });
    loop.emit({ type: "cameraUpdated", top: -1920, bottom: -1280 });
    loop.emit({ type: "spawn" });

    loop.emit({ type: "restart", seed: 7 });
    const afterRestart = { platforms, enemies, pickups };
    const fresh = generateForSeed(7, 0);
    expect(afterRestart).toEqual(fresh);
  });

  it("pauses generation every 5 blocks for a Big Boss, then unlocks the star and drops platforms on bossDefeated", () => {
    const loop = new EventLoop<Events>();
    new PlatformGenerator().connect(loop);
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    const pickups: ExtraLifePickup[] = [];
    const dropped: number[] = [];
    loop.on("platformsReset", (e) => platforms.push(...e.platforms));
    loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
    loop.on("enemiesReset", (e) => enemies.push(...e.enemies));
    loop.on("enemiesAdded", (e) => enemies.push(...e.enemies));
    loop.on("pickupsReset", (e) => pickups.push(...e.pickups));
    loop.on("pickupsAdded", (e) => pickups.push(...e.pickups));
    loop.on("platformsDropped", (e) => dropped.push(...e.platformIds));

    loop.emit({ type: "restart", seed: 77 });
    const fullTop = -extraLifeIntervalBlocks * 3 * blockHeightPx - 320;
    loop.emit({
      type: "cameraUpdated",
      top: fullTop,
      bottom: fullTop + viewport.height,
    });
    loop.emit({ type: "spawn" });

    const bossDeckY = startBaselineY - extraLifeIntervalBlocks * blockHeightPx;
    expect(platforms.filter((p) => p.y < bossDeckY)).toHaveLength(0);
    // Keep the 3 tiers directly beneath block 5 free of bouncy pads.
    const approachMinY = bossDeckY + blockHeightPx;
    const approachMaxY = bossDeckY + bossApproachClearanceTiers * blockHeightPx;
    const approachBouncy = platforms.filter(
      (p) => p.kind === "bouncy" && p.y >= approachMinY && p.y <= approachMaxY,
    );
    expect(approachBouncy).toHaveLength(0);
    expect(pickups).toHaveLength(0);
    expect(platforms.filter((p) => p.y === bossDeckY)).toEqual([
      expect.objectContaining({
        x: playableMinX,
        y: bossDeckY,
        width: playableMaxX - playableMinX,
        kind: "normal",
      }),
    ]);
    expect(
      enemies.filter((e) => e.bossTier === extraLifeIntervalBlocks),
    ).toEqual([
      expect.objectContaining({ kind: "bossBig", hp: 10, maxHp: 10 }),
    ]);

    loop.emit({
      type: "bossDefeated",
      tierIndex: extraLifeIntervalBlocks,
      y: bossDeckY,
    });
    const expectedStarY =
      bossDeckY - extraLifeBounds.height - extraLifeBounds.hoverOffsetPx;
    expect(pickups).toEqual([
      expect.objectContaining({
        x: Math.round((viewport.width - extraLifeBounds.width) / 2),
        y: expectedStarY,
      }),
    ]);
    expect(platforms.filter((p) => p.y < bossDeckY).length).toBeGreaterThan(0);
    expect(dropped.length).toBeGreaterThan(0);

    // Next boss arena spawns, keeps its 3-tier approach Bouncy-free, and pauses at block 10.
    const secondTier = extraLifeIntervalBlocks * 2;
    const secondDeckY = startBaselineY - secondTier * blockHeightPx;
    expect(platforms.filter((p) => p.y < secondDeckY)).toHaveLength(0);
    const secondApproachBouncy = platforms.filter(
      (p) =>
        p.kind === "bouncy" &&
        p.y >= secondDeckY + blockHeightPx &&
        p.y <= secondDeckY + bossApproachClearanceTiers * blockHeightPx,
    );
    expect(secondApproachBouncy).toHaveLength(0);
    expect(enemies.filter((e) => e.bossTier === secondTier)).toEqual([
      expect.objectContaining({ kind: "bossBig", hp: 10, maxHp: 10 }),
    ]);

    loop.emit({
      type: "bossDefeated",
      tierIndex: secondTier,
      y: secondDeckY,
    });
    expect(pickups).toHaveLength(2);
    expect(platforms.filter((p) => p.y < secondDeckY).length).toBeGreaterThan(
      0,
    );
  });
});
