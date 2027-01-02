import type Phaser from "phaser";
import type { Enemy } from "../events/types";
import { palette } from "./palette";

const spikeCount = 8;
const rimSegments = 12;
const studCount = 4;
export const rollerSpikeTipLengthPx = 3;
const spikeBaseHalfAngleRad = 0.32;
const faceRadiusRatio = 0.72;
const studOrbitRatio = 0.84;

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

/** Draw 8 radial silver/red-tipped hazard spikes around the curled shell including across the top. */
function drawShellSpikes(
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

/** Draw 4 rotating crimson armor studs along the outer shell rim to sell the slow spin. */
function drawShellStuds(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
) {
  const orbit = radius * studOrbitRatio;
  g.fillStyle(palette.dangerousStripe);
  for (let i = 0; i < studCount; i++) {
    const a = angle + (i * Math.PI * 2) / studCount;
    g.fillRect(
      Math.round(cx + Math.cos(a) * orbit) - 1,
      Math.round(cy + Math.sin(a) * orbit) - 1,
      3,
      3,
    );
  }
}

/** Build a rounded lower-arc polygon hugging `faceRadius` below `cy + chinOffsetY`. */
function buildChinArcPoints(
  cx: number,
  cy: number,
  faceRadius: number,
  chinOffsetY: number,
): Point2D[] {
  const startAngle = Math.asin(chinOffsetY / faceRadius);
  const endAngle = Math.PI - startAngle;
  const steps = 6;
  const points: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / steps;
    points.push({
      x: cx + Math.cos(a) * faceRadius,
      y: cy + Math.sin(a) * faceRadius,
    });
  }
  return points;
}

/** Draw the upright creature face with curved chin shade, angry directional eyes, and fangs. */
function drawRollerFace(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  vx: number,
) {
  const faceRadius = radius * faceRadiusRatio;
  g.fillStyle(palette.enemyBody).fillPoints(
    buildCirclePoints(cx, cy, faceRadius, rimSegments, 0),
    true,
  );
  // Clipped lower-arc chin shade stays flush inside the circular orange face.
  g.fillStyle(palette.rollerBody).fillPoints(
    buildChinArcPoints(cx, cy, faceRadius, 3),
    true,
  );
  const shift = Math.sign(vx) * 2;
  const exLeft = Math.round(cx - 5 + shift);
  const exRight = Math.round(cx + 1 + shift);
  const eyeY = Math.round(cy - 3);
  g.fillStyle(palette.enemyEye)
    .fillRect(exLeft, eyeY, 4, 4)
    .fillRect(exRight, eyeY, 4, 4)
    .fillRect(exLeft, eyeY - 1, 4, 1)
    .fillRect(exRight, eyeY - 1, 4, 1);
  g.fillStyle(palette.totemHighlight)
    .fillRect(exLeft + 1, eyeY + 1, 2, 2)
    .fillRect(exRight + 1, eyeY + 1, 2, 2);
  const mouthX = Math.round(cx - 4 + shift);
  const mouthY = Math.round(cy + 4);
  g.fillStyle(palette.enemyEye).fillRect(mouthX, mouthY, 8, 2);
  g.fillStyle(palette.spikeTip)
    .fillRect(mouthX + 1, mouthY, 1, 2)
    .fillRect(mouthX + 6, mouthY, 1, 2);
}

/**
 * Draw an unstompable rolling spiky enemy creature (`28×28` body + protruding spikes).
 * The spiked shell spins slowly with travel while freezing upright under `reducedMotion`.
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
  drawShellSpikes(g, cx, cy, radius, angle);
  g.fillStyle(palette.rollerRim).fillPoints(
    buildCirclePoints(cx, cy, radius, rimSegments, angle),
    true,
  );
  drawShellStuds(g, cx, cy, radius, angle);
  drawRollerFace(g, cx, cy, radius, enemy.vx);
}
