import type Phaser from "phaser";
import { viewport } from "../config";
import type { ExtraLifePickup } from "../events/types";
import { palette } from "./palette";

/** Draw a single floating golden winged Extra-Life Totem pickup with a mint-teal core gem. */
function drawSingleTotem(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  pickup: ExtraLifePickup,
) {
  const { width, height } = pickup;
  // Side wings
  g.fillStyle(palette.totemShadow)
    .fillRect(x, y + 7, 5, 7)
    .fillRect(x + width - 5, y + 7, 5, 7);
  g.fillStyle(palette.totemHighlight)
    .fillRect(x, y + 6, 5, 4)
    .fillRect(x + width - 5, y + 6, 5, 4);
  // Central gold totem body & crown
  g.fillStyle(palette.totemShadow).fillRect(
    x + 4,
    y + 3,
    width - 8,
    height - 4,
  );
  g.fillStyle(palette.totemGold).fillRect(x + 5, y + 2, width - 10, height - 5);
  g.fillStyle(palette.totemHighlight).fillRect(x + 7, y, width - 14, 3);
  // Mint-teal core gem matching the player silhouette color
  g.fillStyle(palette.totemGem).fillRect(x + 8, y + 8, 6, 6);
  g.fillStyle(palette.playerEye)
    .fillRect(x + 7, y + 5, 2, 2)
    .fillRect(x + width - 9, y + 5, 2, 2);
}

/** Draw all visible floating Extra-Life Totem pickups with vertical bob offset. */
export function drawExtraLifePickups(
  g: Phaser.GameObjects.Graphics,
  pickups: readonly ExtraLifePickup[],
  cameraTop: number,
  sx: number,
  sy: number,
  bobOffsetPx: number,
) {
  for (const pickup of pickups) {
    const x = Math.round(pickup.x) + sx;
    const y = Math.round(pickup.y - cameraTop) + sy + bobOffsetPx;
    if (y + pickup.height < 0 || y > viewport.height) continue;
    drawSingleTotem(g, x, y, pickup);
  }
}
