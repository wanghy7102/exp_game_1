import type Phaser from "phaser";
import { cameraConfig, viewport } from "../config";
import type { Platform } from "../events/types";
import { palette } from "./palette";

/** Horizontal distance from each platform edge to its suspending chain centerline. */
export const chainInsetPx = 8;

const chainLinkPitchPx = 10;
const anchorWidthPx = 6;
const anchorHeightPx = 3;

/**
 * Compute chain opacity for a platform's screen-space anchor Y.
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

/** Draw one vertical alternating pixel-art chain rising from anchorY to the viewport top. */
function drawSingleChain(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  anchorY: number,
  alpha: number,
) {
  const startY = Math.round(anchorY) - 2;
  g.fillStyle(palette.chainDark, alpha);
  g.fillRect(
    Math.round(cx) - anchorWidthPx / 2,
    startY,
    anchorWidthPx,
    anchorHeightPx,
  );
  for (
    let linkY = startY;
    linkY > -chainLinkPitchPx;
    linkY -= chainLinkPitchPx
  ) {
    // Open 4×6 outer ring link
    g.fillRect(Math.round(cx) - 2, linkY - 5, 1, 4);
    g.fillRect(Math.round(cx) + 1, linkY - 5, 1, 4);
    g.fillRect(Math.round(cx) - 1, linkY - 6, 2, 1);
    g.fillRect(Math.round(cx) - 1, linkY - 1, 2, 1);
  }
  g.fillStyle(palette.chainLink, alpha);
  for (
    let linkY = startY;
    linkY > -chainLinkPitchPx;
    linkY -= chainLinkPitchPx
  ) {
    // Connecting 2×6 sideways link bridging adjacent outer rings
    g.fillRect(Math.round(cx) - 1, linkY - 11, 2, 6);
  }
}

/** Draw subtle darker-background suspension chains on both sides of a platform. */
export function drawPlatformChains(
  g: Phaser.GameObjects.Graphics,
  platform: Platform,
  x: number,
  anchorY: number,
) {
  const alpha = computeChainAlpha(anchorY);
  if (alpha <= 0) return;
  drawSingleChain(g, x + chainInsetPx, anchorY, alpha);
  drawSingleChain(g, x + platform.width - chainInsetPx, anchorY, alpha);
}
