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
import type { Events, Platform } from "../../src/events/types";
import {
  maxHorizontalDeltaPx,
  PlatformGenerator,
} from "../../src/game/PlatformGenerator";

/** Generate platforms for a seed up to the target camera height. */
function generateForSeed(seed: number, cameraTop = -1280): Platform[] {
  const loop = new EventLoop<Events>();
  new PlatformGenerator().connect(loop);
  const collected: Platform[] = [];
  loop.on("platformsReset", ({ platforms }) => {
    collected.push(...platforms);
  });
  loop.on("platformsAdded", ({ platforms }) => {
    collected.push(...platforms);
  });
  loop.emit({ type: "restart", seed });
  loop.emit({
    type: "cameraUpdated",
    top: cameraTop,
    bottom: cameraTop + viewport.height,
    autoScrollActive: true,
  });
  loop.emit({ type: "spawn" });
  return collected;
}

describe("PlatformGenerator", () => {
  it("replays identical tiers deterministically from the same seed", () => {
    const first = generateForSeed(42);
    const second = generateForSeed(42);
    expect(second).toEqual(first);
  });

  it("creates a starting floor spanning the playable inner wall bounds", () => {
    const platforms = generateForSeed(7, 0);
    expect(platforms[0]).toEqual({
      id: 0,
      x: playableMinX,
      y: startBaselineY,
      width: playableMaxX - playableMinX,
      height: platformDefaults.height,
      kind: "normal",
    });
  });

  it("maintains vertical and horizontal reachability invariants across 100 seeds", () => {
    const maxSafeVerticalStep = blockHeightPx;

    for (let seed = 1; seed <= 100; seed++) {
      const platforms = generateForSeed(seed);
      expect(platforms.length).toBeGreaterThan(15);
      for (let i = 1; i < platforms.length; i++) {
        const prev = platforms[i - 1];
        const curr = platforms[i];
        if (!prev || !curr) throw new Error("Expected consecutive platforms");
        expect(curr.x).toBeGreaterThanOrEqual(playableMinX);
        expect(curr.x + curr.width).toBeLessThanOrEqual(playableMaxX);
        expect(prev.y - curr.y).toBe(maxSafeVerticalStep);
        if (i >= 2) {
          const prevCenter = prev.x + prev.width / 2;
          const currCenter = curr.x + curr.width / 2;
          // +1 px tolerance accounts for Math.round() on platform x positions.
          expect(Math.abs(currCenter - prevCenter)).toBeLessThanOrEqual(
            maxHorizontalDeltaPx + 1,
          );
        }
      }
    }
  });
});
