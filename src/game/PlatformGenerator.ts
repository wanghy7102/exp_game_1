import {
  blockHeightPx,
  cameraConfig,
  platformDefaults,
  playableMaxX,
  playableMinX,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, Platform } from "../events/types";
import { createRng } from "./Rng";

// Derived horizontal jump reach from center is ~198 px at 260 px/s and 64 px climb;
// capping center-to-center delta at 140 px keeps every tier comfortably reachable.
const minHorizontalStepPx = 48;
export const maxHorizontalDeltaPx = 140;
const coinFlipThreshold = 0.5;

/**
 * Generate seeded Normal climbing tiers ahead of the rising camera.
 * Every consecutive tier stays within one block vertically and inside the
 * horizontal jump envelope so no seed can produce an unreachable gap.
 */
export class PlatformGenerator {
  private rng = createRng(1);
  private nextId = 0;
  private nextTierY = startBaselineY;
  private prevCenterX = viewport.width / 2;
  private cameraTop = 0;

  /** Subscribe to restart, camera updates, and spawn phases. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", ({ seed }) => this.reset(loop, seed)),
      loop.on("cameraUpdated", ({ top }) => {
        this.cameraTop = top;
      }),
      loop.on("spawn", () => this.spawnAhead(loop)),
    ]);
  }

  /** Re-seed the generator and emit the starting base floor plus initial tiers. */
  private reset(loop: EventLoop<Events>, seed: number) {
    this.rng = createRng(seed);
    this.nextId = 0;
    this.nextTierY = startBaselineY;
    this.prevCenterX = viewport.width / 2;
    this.cameraTop = 0;

    const baseFloor: Platform = {
      id: this.nextId++,
      x: playableMinX,
      y: startBaselineY,
      width: playableMaxX - playableMinX,
      height: platformDefaults.height,
      kind: "normal",
    };
    this.nextTierY = startBaselineY - blockHeightPx;
    const platforms: Platform[] = [baseFloor, ...this.createUpcomingTiers()];
    loop.emit({ type: "platformsReset", platforms });
  }

  /** Generate and emit any tiers needed above the current camera top. */
  private spawnAhead(loop: EventLoop<Events>) {
    const added = this.createUpcomingTiers();
    if (added.length > 0)
      loop.emit({ type: "platformsAdded", platforms: added });
  }

  /** Fill climbing tiers until generation stays ahead of the spawn horizon. */
  private createUpcomingTiers(): Platform[] {
    const targetTop = this.cameraTop - cameraConfig.spawnAheadPx;
    const created: Platform[] = [];
    while (this.nextTierY > targetTop) {
      created.push(this.createNextPlatform());
      this.nextTierY -= blockHeightPx;
    }
    return created;
  }

  /** Create one reachable Normal platform inside solid tower wall bounds. */
  private createNextPlatform(): Platform {
    const width = platformDefaults.normalWidth;
    const halfWidth = width / 2;
    const minCenterX = playableMinX + halfWidth;
    const maxCenterX = playableMaxX - halfWidth;
    const direction = this.chooseDirection(minCenterX, maxCenterX);
    const span = maxHorizontalDeltaPx - minHorizontalStepPx;
    const step = minHorizontalStepPx + this.rng() * span;
    const rawCenter = this.prevCenterX + direction * step;
    const centerX = Math.max(minCenterX, Math.min(maxCenterX, rawCenter));
    this.prevCenterX = centerX;
    return {
      id: this.nextId++,
      x: Math.round(centerX - halfWidth),
      y: this.nextTierY,
      width,
      height: platformDefaults.height,
      kind: "normal",
    };
  }

  /** Choose left or right step direction without pinning against either tower wall. */
  private chooseDirection(minCenterX: number, maxCenterX: number): -1 | 1 {
    if (this.prevCenterX - minHorizontalStepPx < minCenterX) return 1;
    if (this.prevCenterX + minHorizontalStepPx > maxCenterX) return -1;
    return this.rng() < coinFlipThreshold ? -1 : 1;
  }
}
