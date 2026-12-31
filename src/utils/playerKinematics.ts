import { fixedStepSeconds } from "../config";
import type { InputSnapshot } from "../events/types";

const gravityPxPerSec2 = 1800;
const fastFallGravityMultiplier = 1.8;
const maxFallSpeedPxPerSec = 900;
const maxFastFallSpeedPxPerSec = 1260;
const maxHorizontalSpeedPxPerSec = 260;
const groundAccelPxPerSec2 = 2200;
const groundFrictionPxPerSec2 = 2000;
const airControlFactor = 0.85;

/**
 * Advance horizontal velocity (px/s) for one fixed 60 Hz tick with opposing-input
 * cancellation, ground/air control scaling, and smooth decay from boss-stomp overspeed.
 */
export function stepHorizontalVelocity(
  vx: number,
  input: InputSnapshot,
  grounded: boolean,
): number {
  const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const control = grounded ? 1 : airControlFactor;
  const accel = groundAccelPxPerSec2 * control * fixedStepSeconds;
  const friction = groundFrictionPxPerSec2 * control * fixedStepSeconds;
  if (Math.abs(vx) > maxHorizontalSpeedPxPerSec) {
    const opposing = direction !== 0 && Math.sign(direction) !== Math.sign(vx);
    if (opposing) return vx + direction * accel;
    const target = Math.sign(vx) * maxHorizontalSpeedPxPerSec;
    return Math.abs(vx - target) <= friction
      ? target
      : vx - Math.sign(vx) * friction;
  }
  if (direction !== 0) {
    return Math.max(
      -maxHorizontalSpeedPxPerSec,
      Math.min(maxHorizontalSpeedPxPerSec, vx + direction * accel),
    );
  }
  if (Math.abs(vx) <= friction) return 0;
  return vx - Math.sign(vx) * friction;
}

/**
 * Advance vertical velocity (px/s) for one fixed 60 Hz tick with optional fast-fall
 * gravity scaling and terminal speed clamping.
 */
export function stepVerticalVelocity(vy: number, fastFalling: boolean): number {
  const gravity = fastFalling
    ? gravityPxPerSec2 * fastFallGravityMultiplier
    : gravityPxPerSec2;
  const terminalSpeed = fastFalling
    ? maxFastFallSpeedPxPerSec
    : maxFallSpeedPxPerSec;
  return Math.min(vy + gravity * fixedStepSeconds, terminalSpeed);
}
