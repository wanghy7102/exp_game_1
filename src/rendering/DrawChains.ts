import type Phaser from "phaser";
import { cameraConfig, viewport } from "../config";
import type { Platform } from "../events/types";
import { palette } from "./palette";

/** Horizontal distance from each platform edge to its suspending chain centerline. */
export const chainInsetPx = 10;

/** Vertical distance over which each chain fades from solid at the platform to transparent above. */
export const chainFadeHeightPx = 72;

interface ChainColors {
  readonly ring: number;
  readonly link: number;
}

const defaultChainColors: ChainColors = {
  ring: palette.chainDark,
  link: palette.chainLink,
};

const dangerChainColors: ChainColors = {
  ring: palette.dangerChainDark,
  link: palette.dangerChainLink,
};

const chainLinkPitchPx = 20;
const anchorWidthPx = 12;
const anchorHeightPx = 6;

/**
 * Compute base chain opacity for a platform's screen-space anchor Y.
 * Returns 1 while visible, fades linearly across `cullBelowPx` below the viewport
 * so chains never pop out before `PlatformField` culls the platform, and returns
 * 0 above the top edge or past the cull limit.
 */
export function computeChainAlpha(screenY: number): number {
  if (screenY <= 0 || screenY >= viewport.height + cameraConfig.cullBelowPx) {
    return 0;
  }
  if (screenY <= viewport.height) return 1;
  return 1 - (screenY - viewport.height) / cameraConfig.cullBelowPx;
}

/** Compute opacity for one link located `distAbovePx` above the platform anchor. */
export function computeChainLinkAlpha(
  baseAlpha: number,
  distAbovePx: number,
): number {
  if (baseAlpha <= 0 || distAbovePx >= chainFadeHeightPx) return 0;
  if (distAbovePx <= 0) return baseAlpha;
  return baseAlpha * (1 - distAbovePx / chainFadeHeightPx);
}

/** Draw one 8×12 chamfered open outer ring link centered horizontally at `centerX`. */
function drawRingLink(
  g: Phaser.GameObjects.Graphics,
  centerX: number,
  linkY: number,
  alpha: number,
  colors: ChainColors,
) {
  g.fillStyle(colors.ring, alpha);
  g.fillRect(centerX - 4, linkY - 10, 2, 8);
  g.fillRect(centerX + 2, linkY - 10, 2, 8);
  g.fillRect(centerX - 2, linkY - 12, 4, 2);
  g.fillRect(centerX - 2, linkY - 2, 4, 2);
}

/**
 * Draw one 2× vertical alternating pixel-art chain rising from `anchorY`,
 * solid at the platform and fading smoothly upward into the dark tower shaft.
 */
function drawSingleChain(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  anchorY: number,
  baseAlpha: number,
  colors: ChainColors,
) {
  const centerX = Math.round(cx);
  const startY = Math.round(anchorY) - 4;
  g.fillStyle(colors.ring, baseAlpha);
  g.fillRect(
    centerX - anchorWidthPx / 2,
    startY,
    anchorWidthPx,
    anchorHeightPx,
  );
  for (
    let linkY = startY;
    linkY > -chainLinkPitchPx;
    linkY -= chainLinkPitchPx
  ) {
    const distAbove = startY - linkY;
    const ringAlpha = computeChainLinkAlpha(baseAlpha, distAbove);
    if (ringAlpha <= 0) break;
    drawRingLink(g, centerX, linkY, ringAlpha, colors);
    const bridgeAlpha = computeChainLinkAlpha(
      baseAlpha,
      distAbove + chainLinkPitchPx / 2,
    );
    if (bridgeAlpha > 0) {
      // Flush 4×8 connecting link spanning between adjacent outer rings (zero overlap seam).
      g.fillStyle(colors.link, bridgeAlpha);
      g.fillRect(centerX - 2, linkY - 20, 4, 8);
    }
  }
}

/** Draw 2× suspension chains on both sides (dark red for Dangerous, slate for Normal/Bouncy). */
export function drawPlatformChains(
  g: Phaser.GameObjects.Graphics,
  platform: Platform,
  x: number,
  anchorY: number,
) {
  const alpha = computeChainAlpha(anchorY);
  if (alpha <= 0) return;
  const colors =
    platform.kind === "dangerous" ? dangerChainColors : defaultChainColors;
  drawSingleChain(g, x + chainInsetPx, anchorY, alpha, colors);
  drawSingleChain(g, x + platform.width - chainInsetPx, anchorY, alpha, colors);
}
