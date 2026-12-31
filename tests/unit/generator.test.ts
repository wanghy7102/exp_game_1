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
  bouncyClearanceTiers,
  bouncyColumnMarginPx,
  maxHorizontalDeltaPx,
  PlatformGenerator,
} from "../../src/game/PlatformGenerator";

/** Generate platforms, enemies, and pickups for a seed up to the target camera height. */
function generateForSeed(
  seed: number,
  cameraTop = -1920,
): { platforms: Platform[]; enemies: Enemy[]; pickups: ExtraLifePickup[] } {
  const loop = new EventLoop<Events>();
  new PlatformGenerator().connect(loop);
  const platforms: Platform[] = [];
  const enemies: Enemy[] = [];
  const pickups: ExtraLifePickup[] = [];
  loop.on("platformsReset", (e) => platforms.push(...e.platforms));
  loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
  loop.on("enemiesReset", (e) => enemies.push(...e.enemies));
  loop.on("enemiesAdded", (e) => enemies.push(...e.enemies));
  loop.on("pickupsReset", (e) => pickups.push(...e.pickups));
  loop.on("pickupsAdded", (e) => pickups.push(...e.pickups));
  loop.emit({ type: "restart", seed });
  loop.emit({
    type: "cameraUpdated",
    top: cameraTop,
    bottom: cameraTop + viewport.height,
  });
  loop.emit({ type: "spawn" });
  return { platforms, enemies, pickups };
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

  it("maintains safe reachability, hazard clearance, and host-platform enemy rules across 100 seeds", () => {
    let sawBouncy = false;
    let sawStandardNormal = false;
    let sawLongNormal = false;
    let sawDangerous = false;
    let sawEnemy = false;
    let patrolCount = 0;
    let helmetCount = 0;

    for (let seed = 1; seed <= 100; seed++) {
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

      for (let i = 1; i < safe.length; i++) {
        const prev = safe[i - 1];
        const curr = safe[i];
        if (!prev || !curr) throw new Error("Expected consecutive safe tiers");
        expect(prev.y - curr.y).toBe(blockHeightPx);
        if (
          i >= 2 &&
          curr.width < playableMaxX - playableMinX &&
          prev.width < playableMaxX - playableMinX
        ) {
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

      for (const enemy of enemies) {
        sawEnemy = true;
        if (enemy.kind === "helmet") {
          helmetCount++;
          const tier = Math.round(
            (startBaselineY - (enemy.y + enemy.height)) / blockHeightPx,
          );
          expect(tier).toBeGreaterThanOrEqual(10);
        } else {
          patrolCount++;
        }
        const host = safe.find(
          (p) =>
            p.kind === "normal" &&
            p.y === enemy.y + enemy.height &&
            enemy.minX === p.x &&
            enemy.maxX === p.x + p.width,
        );
        expect(host).toBeDefined();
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
    const pickups: ExtraLifePickup[] = [];
    loop.on("platformsReset", (e) => platforms.push(...e.platforms));
    loop.on("platformsAdded", (e) => platforms.push(...e.platforms));
    loop.on("enemiesReset", (e) => enemies.push(...e.enemies));
    loop.on("enemiesAdded", (e) => enemies.push(...e.enemies));
    loop.on("pickupsReset", (e) => pickups.push(...e.pickups));
    loop.on("pickupsAdded", (e) => pickups.push(...e.pickups));
    loop.emit({ type: "restart", seed: 42 });
    for (const top of [-256, -640, -1024, -1408, -1920]) {
      loop.emit({ type: "cameraUpdated", top, bottom: top + viewport.height });
      loop.emit({ type: "spawn" });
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

  it("pauses generation at block 100 for a Big Boss, then unlocks the star and drops platforms on bossDefeated", () => {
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
    const fullTop = -extraLifeIntervalBlocks * 2 * blockHeightPx - 320;
    loop.emit({
      type: "cameraUpdated",
      top: fullTop,
      bottom: fullTop + viewport.height,
    });
    loop.emit({ type: "spawn" });

    const block100Y = startBaselineY - extraLifeIntervalBlocks * blockHeightPx;
    expect(platforms.filter((p) => p.y < block100Y)).toHaveLength(0);
    // Keep the 4 tiers directly beneath block 100 free of bouncy pads.
    const approachMinY = block100Y + blockHeightPx;
    const approachMaxY = block100Y + bouncyClearanceTiers * blockHeightPx;
    const approachBouncy = platforms.filter(
      (p) => p.kind === "bouncy" && p.y >= approachMinY && p.y <= approachMaxY,
    );
    expect(approachBouncy).toHaveLength(0);
    expect(pickups).toHaveLength(0);
    expect(platforms.filter((p) => p.y === block100Y)).toEqual([
      expect.objectContaining({
        x: playableMinX,
        y: block100Y,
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
      y: block100Y,
    });
    const expectedStarY =
      block100Y - extraLifeBounds.height - extraLifeBounds.hoverOffsetPx;
    expect(pickups).toEqual([
      expect.objectContaining({
        x: Math.round((viewport.width - extraLifeBounds.width) / 2),
        y: expectedStarY,
      }),
    ]);
    expect(platforms.filter((p) => p.y < block100Y).length).toBeGreaterThan(0);
    expect(dropped.length).toBeGreaterThan(0);
  });
});
