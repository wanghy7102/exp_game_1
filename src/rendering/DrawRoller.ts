import type Phaser from "phaser";
import type { Enemy } from "../events/types";
import { palette } from "./palette";

const spikeCount = 8;
const bodySegments = 16;
export const rollerSpikeTipLengthPx = 2;
const spikeBaseHalfAngleRad = 0.22;
const shadowOffsetRatio = 0.5;
const eyeSizePx = 4;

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

/** Build a rounded lower-arc shadow polygon hugging `radius` below `cy + offsetY`. */
function buildShadowArcPoints(
  cx: number,
  cy: number,
  radius: number,
  offsetY: number,
): Point2D[] {
  const startAngle = Math.asin(offsetY / radius);
  const endAngle = Math.PI - startAngle;
  const steps = 6;
  const points: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / steps;
    points.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return points;
}

/** Draw 8 tiny stubby radial spikes rotating around the circular enemy body. */
function drawStubbySpikes(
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
    g.fillStyle(palette.enemyBody).fillTriangle(lx, ly, tipX, tipY, rx, ry);
    g.fillStyle(palette.enemyCrown).fillRect(
      Math.round(tipX),
      Math.round(tipY),
      1,
      1,
    );
  }
}

/**
 * Draw a rolling enemy styled like a regular patrol enemy as a circle (`28×28`)
 * with vertically centered directional eyes and 8 tiny orange stubby spikes
 * (spikes freeze upright under `reducedMotion`).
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
  drawStubbySpikes(g, cx, cy, radius, angle);
  g.fillStyle(palette.enemyBody).fillPoints(
    buildCirclePoints(cx, cy, radius, bodySegments, 0),
    true,
  );
  g.fillStyle(palette.enemyShadow).fillPoints(
    buildShadowArcPoints(cx, cy, radius, radius * shadowOffsetRatio),
    true,
  );
  const shift = Math.sign(enemy.vx) * 2;
  const eyeY = Math.round(cy - eyeSizePx / 2);
  g.fillStyle(palette.enemyEye)
    .fillRect(Math.round(cx - 6 + shift), eyeY, eyeSizePx, eyeSizePx)
    .fillRect(Math.round(cx + 2 + shift), eyeY, eyeSizePx, eyeSizePx);
}
