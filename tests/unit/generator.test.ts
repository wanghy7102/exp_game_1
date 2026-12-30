import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  platformDefaults,
  playableMaxX,
  playableMinX,
  startBaselineY,
  viewport,
} from "../../src/config";
import { EventLoop } from "../../src/events/EventLoop";
import type { Enemy, Events, Platform } from "../../src/events/types";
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
    autoScrollActive: true,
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

  it("maintains safe reachability, hazard clearance, and host-platform enemy rules across 100 seeds", () => {
    let sawBouncy = false;
    let sawDangerous = false;
    let sawEnemy = false;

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
      }

      for (let i = 1; i < safe.length; i++) {
        const prev = safe[i - 1];
        const curr = safe[i];
        if (!prev || !curr) throw new Error("Expected consecutive safe tiers");
        expect(prev.y - curr.y).toBe(blockHeightPx);
        if (i >= 2) {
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
    expect(sawBouncy).toBe(true);
    expect(sawDangerous).toBe(true);
    expect(sawEnemy).toBe(true);
  });
});
