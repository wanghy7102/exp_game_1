import { cameraConfig, viewport } from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, ExtraLifePickup } from "../events/types";

/**
 * Owns active floating Extra-Life Totem pickups, removing collected items and
 * culling pickups that fall below the elevated camera.
 */
export class PickupManager {
  private pickups: ExtraLifePickup[] = [];
  private cameraBottom: number = viewport.height;

  /** Subscribe to pickup generation, collection, camera updates, culling, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("pickupsReset", ({ pickups }) => {
        this.pickups = [...pickups];
        this.cameraBottom = viewport.height;
      }),
      loop.on("pickupsAdded", ({ pickups }) => {
        this.pickups.push(...pickups);
      }),
      loop.on("cameraUpdated", ({ bottom }) => {
        this.cameraBottom = bottom;
      }),
      loop.on("extraLifeCollected", ({ pickupId }) => {
        this.pickups = this.pickups.filter((pickup) => pickup.id !== pickupId);
      }),
      loop.on("spawn", () => {
        const cullLimit = this.cameraBottom + cameraConfig.cullBelowPx;
        this.pickups = this.pickups.filter((pickup) => pickup.y <= cullLimit);
        loop.emit({ type: "pickupsSnapshot", pickups: this.pickups });
      }),
      loop.on("render", () =>
        loop.emit({ type: "renderPickups", pickups: this.pickups }),
      ),
    ]);
  }
}
