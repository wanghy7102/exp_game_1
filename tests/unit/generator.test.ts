import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  checkpointIntervalBlocks,
  platformDefaults,
  playableMaxX,
  playableMinX,
  startBaselineY,
  viewport,
} from "../../src/config";
import { EventLoop } from "../../src/events/EventLoop";
import type { Enemy, Events, Platform } from "../../src/events/types";
import {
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

/** Generate platforms and enemies for a seed up to the target camera height. */
function generateForSeed(
  seed: number,
  cameraTop = -1920,
): { platforms: Platform[]; enemies: Enemy[] } {
  const loop = new EventLoop<Events>();
  new PlatformGenerator().connect(loop);
  const platforms: Platform[] = [];
  const enemies: Enemy[] = [];
  loop.on("platformsReset", (e) => platforms.push(...e.platforms));
  loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
  loop.on("enemiesReset", (e) => enemies.push(...e.enemies));
  loop.on("enemiesAdded", (e) => enemies.push(...e.enemies));
  loop.emit({ type: "restart", seed });
  loop.emit({
    type: "cameraUpdated",
    top: cameraTop,
    bottom: cameraTop + viewport.height,
  });
  loop.emit({ type: "spawn" });
  return { platforms, enemies };
}

describe("PlatformGenerator", () => {
  it("replays identical platforms and enemies deterministically from the same seed", () => {
    const first = generateForSeed(42);
    const second = generateForSeed(42);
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
    let sawEnemy = false;
    let patrolCount = 0;
    let helmetCount = 0;

    for (let seed = 1; seed <= 200; seed++) {
      const { platforms, enemies } = generateForSeed(seed);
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
          const isStandard = p.width === platformDefaults.normalWidth;
          const isLong =
            p.width >= platformDefaults.longNormalMinWidth &&
            p.width <= platformDefaults.longNormalMaxWidth;
          expect(isStandard || isLong).toBe(true);
          if (isStandard) sawStandardNormal = true;
          if (isLong) sawLongNormal = true;
        }
      }

      const safeIndexByY = new Map<number, number>();
      for (let i = 0; i < safe.length; i++) {
        const current = safe[i];
        if (current) safeIndexByY.set(current.y, i);
      }

      for (let i = 1; i < safe.length; i++) {
        const prev = safe[i - 1];
        const curr = safe[i];
        if (!prev || !curr) throw new Error("Expected consecutive safe tiers");
        expect(prev.y - curr.y).toBe(blockHeightPx);
        if (
          i >= 2 &&
          curr.kind !== "checkpoint" &&
          prev.kind !== "checkpoint"
        ) {
          const prevCenter = prev.x + prev.width / 2;
          const currCenter = curr.x + curr.width / 2;
          // +1 px tolerance accounts for Math.round() on platform x positions.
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
        expect(hostSafe).toBeDefined();
        expect(prevSafe).toBeDefined();
        if (!hostSafe || !prevSafe) continue;

        // No spikes on bouncy tiers, checkpoint tiers, or enemy tiers.
        expect(hostSafe.kind).toBe("normal");
        expect(enemyTierSet.has(hazard.y)).toBe(false);

        // No spikes overlapping the launch ledge, jump corridor [prevSafe, hostSafe], or prevPrevSafe (tier - 2).
        const corridorStart =
          Math.min(prevSafe.x, hostSafe.x) - platformDefaults.hazardClearancePx;
        const corridorEnd =
          Math.max(prevSafe.x + prevSafe.width, hostSafe.x + hostSafe.width) +
          platformDefaults.hazardClearancePx;
        const overlapsCorridor =
          hazard.x < corridorEnd && hazard.x + hazard.width > corridorStart;
        expect(overlapsCorridor).toBe(false);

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

      for (const enemy of enemies) {
        sawEnemy = true;
        const host = safe.find(
          (p) =>
            p.kind === "normal" &&
            p.y === enemy.y + enemy.height &&
            enemy.minX === p.x &&
            enemy.maxX === p.x + p.width,
        );
        expect(host).toBeDefined();
        expect(enemy.vx).not.toBe(0);
        expect(enemy.x).toBeGreaterThanOrEqual(enemy.minX);
        expect(enemy.x + enemy.width).toBeLessThanOrEqual(enemy.maxX);
        if (enemy.kind === "helmet") {
          helmetCount++;
          const tier = Math.round(
            (startBaselineY - (enemy.y + enemy.height)) / blockHeightPx,
          );
          expect(tier).toBeGreaterThanOrEqual(10);
          expect(host?.width ?? 0).toBeGreaterThanOrEqual(
            platformDefaults.longNormalMinWidth,
          );
        } else {
          patrolCount++;
        }
      }

      // Ensure no Bouncy platform sits underneath Dangerous or enemy-bearing blocks.
      const bouncyPads = platforms.filter((p) => p.kind === "bouncy");
      const enemyHosts = enemies.map((e) => ({
        x: e.minX,
        width: e.maxX - e.minX,
        y: e.y + e.height,
      }));
      const maxClearancePx = bouncyClearanceTiers * blockHeightPx;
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
      }

      // Ensure no Dangerous spikes sit directly above enemy hosts within stomp/jump apex.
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
    expect(sawEnemy).toBe(true);
    expect(helmetCount).toBeGreaterThan(0);
    expect(helmetCount).toBeLessThan(patrolCount);
  });

  it("matches single-shot output when spawning incrementally across camera chunks", () => {
    const single = generateForSeed(42, -1920);
    const loop = new EventLoop<Events>();
    new PlatformGenerator().connect(loop);
    const platforms: Platform[] = [];
    const enemies: Enemy[] = [];
    loop.on("platformsReset", (e) => platforms.push(...e.platforms));
    loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
    loop.on("enemiesReset", (e) => enemies.push(...e.enemies));
    loop.on("enemiesAdded", (e) => enemies.push(...e.enemies));
    loop.emit({ type: "restart", seed: 42 });
    for (const top of [-256, -640, -1024, -1408, -1920]) {
      loop.emit({ type: "cameraUpdated", top, bottom: top + viewport.height });
      loop.emit({ type: "spawn" });
    }
    expect({ platforms, enemies }).toEqual(single);
  });

  it("clears recentBouncy tracking across restarts on the same generator instance", () => {
    const loop = new EventLoop<Events>();
    new PlatformGenerator().connect(loop);
    let platforms: Platform[] = [];
    let enemies: Enemy[] = [];
    loop.on("platformsReset", (e) => {
      platforms = [...e.platforms];
    });
    loop.on("enemiesReset", (e) => {
      enemies = [...e.enemies];
    });
    loop.emit({ type: "restart", seed: 99 });
    loop.emit({ type: "cameraUpdated", top: -1920, bottom: -1280 });
    loop.emit({ type: "spawn" });

    loop.emit({ type: "restart", seed: 7 });
    const afterRestart = { platforms, enemies };
    const fresh = generateForSeed(7, 0);
    expect(afterRestart).toEqual(fresh);
  });

  it("places full-width checkpoint platforms every 100 blocks with zero hazards or enemies, and matches startBlock respawn", () => {
    const fullTop = -checkpointIntervalBlocks * 2 * blockHeightPx - 320;
    const { platforms, enemies } = generateForSeed(77, fullTop);
    for (const block of [
      checkpointIntervalBlocks,
      checkpointIntervalBlocks * 2,
    ]) {
      const y = startBaselineY - block * blockHeightPx;
      const tierPlatforms = platforms.filter((p) => p.y === y);
      expect(tierPlatforms).toEqual([
        expect.objectContaining({
          x: playableMinX,
          y,
          width: playableMaxX - playableMinX,
          kind: "checkpoint",
        }),
      ]);
      expect(enemies.filter((e) => e.y + e.height === y)).toHaveLength(0);
    }

    // Verify fairness clearances hold across checkpoint transitions (tiers 95..105).
    for (let seed = 1; seed <= 20; seed++) {
      const cpTop = -105 * blockHeightPx;
      const { platforms, enemies } = generateForSeed(seed, cpTop);
      const safe = platforms
        .filter((p) => p.kind !== "dangerous")
        .sort((a, b) => b.y - a.y);
      const hazards = platforms.filter((p) => p.kind === "dangerous");
      const safeIndexByY = new Map(safe.map((p, i) => [p.y, i]));
      for (const hazard of hazards) {
        const idx = safeIndexByY.get(hazard.y);
        if (idx === undefined) continue;
        const prev = safe[idx - 1];
        const curr = safe[idx];
        if (!prev || !curr) continue;
        const pp = safe[idx - 2];
        const cStart =
          Math.min(prev.x, curr.x) - platformDefaults.hazardClearancePx;
        const cEnd =
          Math.max(prev.x + prev.width, curr.x + curr.width) +
          platformDefaults.hazardClearancePx;
        expect(hazard.x < cEnd && hazard.x + hazard.width > cStart).toBe(false);
        if (pp) {
          const ppStart = pp.x - platformDefaults.hazardClearancePx;
          const ppEnd = pp.x + pp.width + platformDefaults.hazardClearancePx;
          expect(hazard.x < ppEnd && hazard.x + hazard.width > ppStart).toBe(
            false,
          );
        }
      }
      for (const pad of platforms.filter((p) => p.kind === "bouncy")) {
        for (const host of enemies.map((e) => ({
          x: e.minX,
          width: e.maxX - e.minX,
          y: e.y + e.height,
        }))) {
          const dy = pad.y - host.y;
          const inY =
            dy >= blockHeightPx && dy <= bouncyClearanceTiers * blockHeightPx;
          const inX =
            host.x < pad.x + pad.width + bouncyColumnMarginPx &&
            host.x + host.width > pad.x - bouncyColumnMarginPx;
          expect(inY && inX).toBe(false);
        }
      }
    }

    // Restarting at block 100 preserves the exact platforms and enemies above block 100.
    const loop = new EventLoop<Events>();
    new PlatformGenerator().connect(loop);
    let respawnPlatforms: Platform[] = [];
    let respawnEnemies: Enemy[] = [];
    loop.on("platformsReset", (e) => {
      respawnPlatforms = [...e.platforms];
    });
    loop.on("enemiesReset", (e) => {
      respawnEnemies = [...e.enemies];
    });
    loop.emit({
      type: "restart",
      seed: 77,
      startBlock: checkpointIntervalBlocks,
    });
    const checkpointY =
      startBaselineY - checkpointIntervalBlocks * blockHeightPx;
    expect(respawnPlatforms[0]).toEqual(
      expect.objectContaining({
        x: playableMinX,
        y: checkpointY,
        width: playableMaxX - playableMinX,
        kind: "checkpoint",
      }),
    );
    const minY = respawnPlatforms.at(-1)?.y ?? 0;
    const fullAbove = platforms
      .filter((p) => p.y <= checkpointY && p.y >= minY)
      .map(({ x, y, width, kind }) => ({ x, y, width, kind }));
    const respawnAbove = respawnPlatforms.map(({ x, y, width, kind }) => ({
      x,
      y,
      width,
      kind,
    }));
    expect(respawnAbove).toEqual(fullAbove);
    const fullEnemiesAbove = enemies
      .filter((e) => e.y + e.height <= checkpointY && e.y + e.height >= minY)
      .map(({ x, y, vx, minX, maxX, kind }) => ({
        x,
        y,
        vx,
        minX,
        maxX,
        kind,
      }));
    const respawnEnemiesMapped = respawnEnemies.map(
      ({ x, y, vx, minX, maxX, kind }) => ({ x, y, vx, minX, maxX, kind }),
    );
    expect(respawnEnemiesMapped).toEqual(fullEnemiesAbove);
  });
});
