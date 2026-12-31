import type Phaser from "phaser";
import { viewport } from "../config";
import type { ExtraLifePickup } from "../events/types";
import { palette } from "./palette";

const starPoints = 5;
const innerRadiusRatio = 0.48;
const highlightScale = 0.5;
const shadowOffsetYPx = 1;
const highlightOffsetYPx = -0.5;
const bobPeriodTicks = 10;
const bobAmplitudePx = 3;

interface Point2D {
  readonly x: number;
  readonly y: number;
}

/** Build the 10 alternating outer/inner vertices of a 5-point upright star. */
function buildStarPoints(
  cx: number,
  cy: number,
  outerRadius: number,
): Point2D[] {
  const innerRadius = outerRadius * innerRadiusRatio;
  const totalVertices = starPoints * 2;
  const points: Point2D[] = [];
  for (let i = 0; i < totalVertices; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / starPoints;
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    points.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  }
  return points;
}

/** Draw a single crisp golden 5-point Extra-Life Star with shadow and inner highlight. */
function drawSingleStar(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  pickup: ExtraLifePickup,
) {
  const cx = x + pickup.width / 2;
  const cy = y + pickup.height / 2;
  const outerRadius = pickup.width / 2;
  g.fillStyle(palette.totemShadow).fillPoints(
    buildStarPoints(cx, cy + shadowOffsetYPx, outerRadius),
    true,
  );
  g.fillStyle(palette.totemGold).fillPoints(
    buildStarPoints(cx, cy, outerRadius),
    true,
  );
  g.fillStyle(palette.totemHighlight).fillPoints(
    buildStarPoints(cx, cy + highlightOffsetYPx, outerRadius * highlightScale),
    true,
  );
  // Crisp sparkle accent on the upper-right ray for silhouette pop.
  g.fillStyle(palette.totemHighlight).fillRect(
    Math.round(cx + outerRadius * 0.45),
    Math.round(cy - outerRadius * 0.72),
    2,
    2,
  );
}

/** Draw all visible floating golden Extra-Life Star pickups with gentle vertical bobbing. */
export function drawExtraLifePickups(
  g: Phaser.GameObjects.Graphics,
  pickups: readonly ExtraLifePickup[],
  cameraTop: number,
  sx: number,
  sy: number,
  animTicks: number,
) {
  const bobOffsetPx =
    animTicks > 0
      ? Math.round(Math.sin(animTicks / bobPeriodTicks) * bobAmplitudePx)
      : 0;
  for (const pickup of pickups) {
    const x = Math.round(pickup.x) + sx;
    const y = Math.round(pickup.y - cameraTop) + sy + bobOffsetPx;
    if (y + pickup.height < 0 || y > viewport.height) continue;
    drawSingleStar(g, x, y, pickup);
  }
}
