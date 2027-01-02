import { palette } from "./palette";

/** Altitude zone spans measured in climbing blocks from the starting baseline. */
const originalBlocks = 25;
const hillsBlocks = 6;
const skyBlocks = 100;

export const backdropZones = {
  originalBlocks,
  hillsBlocks,
  skyBlocks,
  hillsStartBlock: originalBlocks,
  skyStartBlock: originalBlocks + hillsBlocks,
  spaceStartBlock: originalBlocks + hillsBlocks + skyBlocks,
} as const;

export interface HillRidge {
  readonly color: number;
  readonly baseHeightPx: number;
  readonly ampPx: number;
  readonly freq: number;
  readonly phase: number;
}

export const hillRidges: readonly HillRidge[] = [
  {
    color: palette.hillFar,
    baseHeightPx: 290,
    ampPx: 62,
    freq: 0.015,
    phase: 0.6,
  },
  {
    color: palette.hillMid,
    baseHeightPx: 205,
    ampPx: 50,
    freq: 0.021,
    phase: 2.1,
  },
  {
    color: palette.hillNear,
    baseHeightPx: 115,
    ampPx: 38,
    freq: 0.028,
    phase: 4.0,
  },
];

export const cloudSpecs = [
  { x: 46, dy: 30, w: 84, h: 18 },
  { x: 268, dy: 96, w: 108, h: 22 },
  { x: 142, dy: 164, w: 92, h: 18 },
] as const;

export const starSpecs = [
  { x: 34, y: 22, s: 2, warm: false },
  { x: 108, y: 68, s: 2, warm: true },
  { x: 176, y: 34, s: 3, warm: false },
  { x: 248, y: 92, s: 2, warm: false },
  { x: 312, y: 40, s: 2, warm: true },
  { x: 392, y: 76, s: 3, warm: false },
  { x: 446, y: 28, s: 2, warm: false },
  { x: 74, y: 154, s: 2, warm: false },
  { x: 156, y: 196, s: 2, warm: true },
  { x: 226, y: 144, s: 2, warm: false },
  { x: 294, y: 214, s: 3, warm: false },
  { x: 364, y: 168, s: 2, warm: true },
  { x: 432, y: 202, s: 2, warm: false },
  { x: 52, y: 268, s: 3, warm: false },
  { x: 196, y: 286, s: 2, warm: false },
  { x: 344, y: 262, s: 2, warm: true },
] as const;

/** Linearly interpolate two 24-bit RGB hex colors with `t` clamped to `[0, 1]`. */
export function lerpColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}
