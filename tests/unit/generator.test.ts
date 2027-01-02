import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  bossBigConfig,
  extraLifeBounds,
  extraLifeIntervalBlocks,
  platformDefaults,
  platformSpikeConfig,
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
  enemyClearanceTiers,
  enemyColumnMarginPx,
  minEnemyTierSpacing,
} from "../../src/game/GeneratorIntervals";
import {
  maxHorizontalDeltaPx,
  PlatformGenerator,
} from "../../src/game/PlatformGenerator";
import { computeDropLayers } from "../../src/game/GeneratorEntities";

/**
 * Generate platforms, enemies, and pickups for a seed up to the target camera height.
 * When `clearBosses` is true, automatically emits `bossDefeated` for each newly spawned
 * boss deck so invariants can be verified across multiple 100-block boss arenas.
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

  it("maintains safe reachability, jump-corridor clearance, bouncy/enemy fairness across 200 seeds", () => {
    let sawBouncy = false;
    let sawStandardNormal = false;
    let sawLongNormal = false;
    let sawDangerous = false;
    let sawSurfaceSpikes = false;
    let patrolCount = 0;
    const fullWidth = playableMaxX - playableMinX;

    for (let seed = 1; seed <= 200; seed++) {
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

      const safeIndexByY = new Map(safe.map((p, i) => [p.y, i]));
      for (let i = 1; i < safe.length; i++) {
        const prev = safe[i - 1];
        const curr = safe[i];
        if (!prev || !curr) throw new Error("Expected consecutive safe tiers");
        expect(prev.y - curr.y).toBe(blockHeightPx);
        if (i >= 2 && curr.width < fullWidth && prev.width < fullWidth) {
          const prevCenter = prev.x + prev.width / 2;
          const currCenter = curr.x + curr.width / 2;
          expect(Math.abs(currCenter - prevCenter)).toBeLessThanOrEqual(
            maxHorizontalDeltaPx + 1,
          );
        }
      }

      const enemyTierSet = new Set(enemies.map((e) => e.y + e.height));
      for (const hazard of hazards) {
        sawDangerous = true;
        const currIndex = safeIndexByY.get(hazard.y);
        expect(currIndex).toBeDefined();
        if (currIndex === undefined) continue;
        const hostSafe = safe[currIndex];
        const prevSafe = safe[currIndex - 1];
        if (!hostSafe || !prevSafe) continue;
        expect(hostSafe.kind).toBe("normal");
        expect(enemyTierSet.has(hazard.y)).toBe(false);
        const corridorStart =
          Math.min(prevSafe.x, hostSafe.x) - platformDefaults.hazardClearancePx;
        const corridorEnd =
          Math.max(prevSafe.x + prevSafe.width, hostSafe.x + hostSafe.width) +
          platformDefaults.hazardClearancePx;
        expect(
          hazard.x < corridorEnd && hazard.x + hazard.width > corridorStart,
        ).toBe(false);
        const prevPrevSafe = safe[currIndex - 2];
        if (prevPrevSafe) {
          const ppStart = prevPrevSafe.x - platformDefaults.hazardClearancePx;
          const ppEnd =
            prevPrevSafe.x +
            prevPrevSafe.width +
            platformDefaults.hazardClearancePx;
          expect(hazard.x < ppEnd && hazard.x + hazard.width > ppStart).toBe(
            false,
          );
        }
      }

      const sortedEnemyTiers = enemies
        .map((e) =>
          Math.round((startBaselineY - (e.y + e.height)) / blockHeightPx),
        )
        .sort((a, b) => a - b);
      for (let i = 1; i < sortedEnemyTiers.length; i++) {
        const prevTier = sortedEnemyTiers[i - 1];
        const currTier = sortedEnemyTiers[i];
        if (prevTier !== undefined && currTier !== undefined) {
          expect(currTier - prevTier).toBeGreaterThanOrEqual(
            minEnemyTierSpacing,
          );
        }
      }

      const patrolEnemies: Enemy[] = [];
      const bossDecks: Array<{ x: number; width: number; y: number }> = [];
      for (const enemy of enemies) {
        if (enemy.kind === "bossBig") {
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

      const hazardTierSet = new Set(hazards.map((h) => h.y));
      const surfaceSpikeSpans: Array<{ x: number; width: number; y: number }> =
        [];
      for (const p of platforms) {
        if (!p.spikes) continue;
        sawSurfaceSpikes = true;
        expect(p.kind).toBe("normal");
        const tier = Math.round((startBaselineY - p.y) / blockHeightPx);
        expect(tier).toBeGreaterThanOrEqual(4);
        expect(tier % extraLifeIntervalBlocks).not.toBe(0);
        expect(p.spikes.width).toBe(platformSpikeConfig.widthPx);
        expect(p.spikes.offsetX).toBeGreaterThanOrEqual(0);
        expect(p.spikes.offsetX + p.spikes.width).toBeLessThanOrEqual(p.width);
        expect(
          p.spikes.offsetX === 0 ||
            p.spikes.offsetX === p.width - p.spikes.width,
        ).toBe(true);
        expect(p.width - p.spikes.width).toBeGreaterThanOrEqual(
          platformDefaults.normalWidth - platformSpikeConfig.widthPx,
        );
        expect(enemyTierSet.has(p.y)).toBe(false);
        expect(hazardTierSet.has(p.y)).toBe(false);
        const currIndex = safeIndexByY.get(p.y);
        const prevPrevSafe =
          currIndex !== undefined ? safe[currIndex - 2] : undefined;
        if (prevPrevSafe) {
          const sx = p.x + p.spikes.offsetX;
          const ppStart = prevPrevSafe.x - platformDefaults.hazardClearancePx;
          const ppEnd =
            prevPrevSafe.x +
            prevPrevSafe.width +
            platformDefaults.hazardClearancePx;
          expect(sx < ppEnd && sx + p.spikes.width > ppStart).toBe(false);
        }
        surfaceSpikeSpans.push({
          x: p.x + p.spikes.offsetX,
          width: p.spikes.width,
          y: p.y,
        });
      }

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
        for (const obstacle of [
          ...hazards,
          ...enemyHosts,
          ...surfaceSpikeSpans,
        ]) {
          const verticalDelta = pad.y - obstacle.y;
          const withinVertical =
            verticalDelta >= blockHeightPx && verticalDelta <= maxClearancePx;
          const overlapsHorizontal =
            obstacle.x < maxX && obstacle.x + obstacle.width > minX;
          expect(withinVertical && overlapsHorizontal).toBe(false);
        }
        for (const deck of bossDecks) {
          const verticalDelta = pad.y - deck.y;
          expect(
            verticalDelta >= blockHeightPx && verticalDelta <= bossClearancePx,
          ).toBe(false);
        }
      }

      const highestTier = Math.round(
        (startBaselineY - (safe[safe.length - 1]?.y ?? startBaselineY)) /
          blockHeightPx,
      );
      const expectedBossCount = Math.floor(
        highestTier / extraLifeIntervalBlocks,
      );
      expect(bossDecks).toHaveLength(expectedBossCount);
      expect(pickups).toHaveLength(expectedBossCount);

      const maxEnemyClearancePx = enemyClearanceTiers * blockHeightPx;
      for (const host of enemyHosts) {
        const minX = host.x - enemyColumnMarginPx;
        const maxX = host.x + host.width + enemyColumnMarginPx;
        for (const hazard of hazards) {
          const verticalDelta = host.y - hazard.y;
          const withinVertical =
            verticalDelta >= blockHeightPx &&
            verticalDelta <= maxEnemyClearancePx;
          const overlapsHorizontal =
            hazard.x < maxX && hazard.x + hazard.width > minX;
          expect(withinVertical && overlapsHorizontal).toBe(false);
        }
      }
    }
    expect(sawBouncy).toBe(true);
    expect(sawStandardNormal).toBe(true);
    expect(sawLongNormal).toBe(true);
    expect(sawDangerous).toBe(true);
    expect(sawSurfaceSpikes).toBe(true);
    expect(patrolCount).toBeGreaterThan(0);
  });

  it("matches single-shot output when spawning incrementally across camera chunks", () => {
    const endTop = -extraLifeIntervalBlocks * blockHeightPx - 320;
    const single = generateForSeed(42, endTop, true);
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
    for (const top of [-256, -1920, -4096, -5760, endTop]) {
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
    expect({ platforms, enemies, pickups }).toEqual(generateForSeed(7, 0));
  });

  it("pauses generation every 100 blocks for a Big Boss, then unlocks the star and drops platforms on bossDefeated", () => {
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
    const approachBouncy = platforms.filter(
      (p) =>
        p.kind === "bouncy" &&
        p.y >= bossDeckY + blockHeightPx &&
        p.y <= bossDeckY + bossApproachClearanceTiers * blockHeightPx,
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
      expect.objectContaining({
        kind: "bossBig",
        hp: bossBigConfig.hp,
        maxHp: bossBigConfig.hp,
      }),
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
      expect.objectContaining({
        kind: "bossBig",
        hp: bossBigConfig.hp,
        maxHp: bossBigConfig.hp,
      }),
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

  it("orders drop layers bottom-to-top and groups platforms sharing the same Y", () => {
    const sample: Platform[] = [
      { id: 1, x: 100, y: 200, width: 96, height: 14, kind: "normal" },
      { id: 2, x: 240, y: 328, width: 96, height: 14, kind: "normal" },
      { id: 3, x: 20, y: 264, width: 96, height: 14, kind: "normal" },
      { id: 4, x: 300, y: 264, width: 84, height: 14, kind: "dangerous" },
    ];
    expect(computeDropLayers(sample)).toEqual([2, 0, 1, 1]);
  });
});
