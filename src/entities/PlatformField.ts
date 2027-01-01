import { cameraConfig, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, Platform } from "../events/types";

/**
 * Owns active platforms in world space, culling entries below the rising camera
 * and publishing snapshots for collision resolution and rendering.
 */
export class PlatformField {
  private platforms: Platform[] = [];
  private cameraBottom: number = viewport.height;

  /** Subscribe to platform generation, camera bounds, spawn culling, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("platformsReset", ({ platforms }) => {
        this.platforms = [...platforms];
      }),
      loop.on("platformsAdded", ({ platforms }) => {
        this.platforms.push(...platforms);
        loop.emit({
          type: "platformsSnapshot",
          platforms: [...this.platforms],
        });
      }),
      loop.on("cameraUpdated", ({ bottom }) => {
        this.cameraBottom = bottom;
      }),
      loop.on("spawn", () => {
        const cullLimit = this.cameraBottom + cameraConfig.cullBelowPx;
        this.platforms = this.platforms.filter((p) => p.y <= cullLimit);
        loop.emit({ type: "platformsSnapshot", platforms: this.platforms });
      }),
      loop.on("render", () =>
        loop.emit({ type: "renderPlatforms", platforms: this.platforms }),
      ),
    ]);
  }
}
