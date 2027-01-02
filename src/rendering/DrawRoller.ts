import type Phaser from "phaser";
import type { Enemy } from "../events/types";
import { palette } from "./palette";

const spikeCount = 8;
const rimSegments = 12;
const spokeCount = 4;
export const rollerSpikeTipLengthPx = 6;
const spikeBaseHalfAngleRad = 0.24;
const hubRadiusRatio = 0.56;
const coreRadiusPx = 4;

interface Point2D {
  readonly x: number;
  readonly y: number;
}

/** Build evenly spaced polygon vertices on a circle centered at `(cx, cy)`. */
function buildCirclePoints(
  cx: number,
  cy: number,
  radius: number,
  segments: number,
  angleOffset: number,
): Point2D[] {
  const points: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const a = angleOffset + (i * Math.PI * 2) / segments;
    points.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  return points;
}

/** Draw 8 radial silver/red-tipped hazard spikes around the wheel including across the top. */
function drawWheelSpikes(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
) {
  const tipRadius = radius + rollerSpikeTipLengthPx;
  const baseRadius = radius - 1;
  for (let i = 0; i < spikeCount; i++) {
    const a = angle + (i * Math.PI * 2) / spikeCount;
    const tipX = cx + Math.cos(a) * tipRadius;
    const tipY = cy + Math.sin(a) * tipRadius;
    const lx = cx + Math.cos(a - spikeBaseHalfAngleRad) * baseRadius;
    const ly = cy + Math.sin(a - spikeBaseHalfAngleRad) * baseRadius;
    const rx = cx + Math.cos(a + spikeBaseHalfAngleRad) * baseRadius;
    const ry = cy + Math.sin(a + spikeBaseHalfAngleRad) * baseRadius;
    g.fillStyle(palette.spikeBase).fillTriangle(lx, ly, tipX, tipY, rx, ry);
    g.fillStyle(palette.spikeTip).fillRect(
      Math.round(tipX) - 1,
      Math.round(tipY) - 1,
      2,
      2,
    );
  }
}

/** Draw 4 rotating hazard spokes radiating from the wheel center to the rim. */
function drawWheelSpokes(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
) {
  g.lineStyle(2, palette.dangerousStripe);
  for (let i = 0; i < spokeCount; i++) {
    const a = angle + (i * Math.PI * 2) / spokeCount;
    g.lineBetween(
      cx + Math.cos(a) * coreRadiusPx,
      cy + Math.sin(a) * coreRadiusPx,
      cx + Math.cos(a) * (radius - 2),
      cy + Math.sin(a) * (radius - 2),
    );
  }
}

/**
 * Draw an unstompable rolling spiked wheel enemy (`28×28` body + protruding spikes).
 * Holds a static upright spike angle when `reducedMotion` is enabled.
 */
export function drawRollerEnemy(
  g: Phaser.GameObjects.Graphics,
  enemy: Enemy,
  x: number,
  y: number,
  reducedMotion = false,
) {
  const radius = enemy.width / 2;
  const cx = x + radius;
  const cy = y + enemy.height / 2;
  const angle = reducedMotion ? 0 : (enemy.rollAngle ?? 0);
  drawWheelSpikes(g, cx, cy, radius, angle);
  g.fillStyle(palette.rollerRim).fillPoints(
    buildCirclePoints(cx, cy, radius, rimSegments, angle),
    true,
  );
  g.fillStyle(palette.rollerBody).fillPoints(
    buildCirclePoints(cx, cy, radius * hubRadiusRatio, rimSegments, angle),
    true,
  );
  drawWheelSpokes(g, cx, cy, radius, angle);
  g.fillStyle(palette.dangerousStripe).fillRect(
    Math.round(cx) - 3,
    Math.round(cy) - 3,
    6,
    6,
  );
  g.fillStyle(palette.spikeTip).fillRect(
    Math.round(cx) - 1,
    Math.round(cy) - 1,
    2,
    2,
  );
}
