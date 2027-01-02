import type Phaser from "phaser";
import { blockHeightPx, startBaselineY, viewport } from "../config";
import {
  backdropZones,
  cloudSpecs,
  hillRidges,
  starSpecs,
  type HillRidge,
} from "./DrawBackdropData";
import { drawMasonryBackdrop } from "./DrawPrimitives";
import { palette } from "./palette";

export { backdropZones };

export type BackdropZone = "original" | "hills" | "sky" | "space";

const skyStripHeightPx = 16;
const skyMidBlock = 95;
const skyHighBlock = 125;
const spaceFadeStartBlock = 128;
const spaceFadeEndBlock = 132;
const cloudFadeEndBlock = 124;
const cloudCellPx = 220;
const spaceCellPx = 320;
const towerRimHeightPx = 4;

/** Return the active altitude backdrop zone for a world block height. */
export function backdropZoneAtBlock(block: number): BackdropZone {
  if (!Number.isFinite(block) || block < backdropZones.hillsStartBlock) {
    return "original";
  }
  if (block < backdropZones.skyStartBlock) return "hills";
  if (block < backdropZones.spaceStartBlock) return "sky";
  return "space";
}

/** Linearly interpolate two 24-bit RGB hex colors with `t` clamped to `[0, 1]`. */
function lerpColor(a: number, b: number, t: number): number {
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

/** Compute the atmospheric sky/space fill color at the given climbing block height. */
export function skyColorAtBlock(block: number): number {
  if (!Number.isFinite(block) || block <= backdropZones.skyStartBlock) {
    return palette.skyLow;
  }
  if (block < skyMidBlock) {
    const t =
      (block - backdropZones.skyStartBlock) /
      (skyMidBlock - backdropZones.skyStartBlock);
    return lerpColor(palette.skyLow, palette.skyMid, t);
  }
  if (block < skyHighBlock) {
    const t = (block - skyMidBlock) / (skyHighBlock - skyMidBlock);
    return lerpColor(palette.skyMid, palette.skyHigh, t);
  }
  if (block < backdropZones.spaceStartBlock) {
    const t =
      (block - skyHighBlock) / (backdropZones.spaceStartBlock - skyHighBlock);
    return lerpColor(palette.skyHigh, palette.spaceBg, t);
  }
  return palette.spaceBg;
}

/** Draw horizontal sky/space atmospheric gradient strips across `[0, bottomY)`. */
function drawSkyGradient(
  g: Phaser.GameObjects.Graphics,
  cameraTop: number,
  bottomY: number,
) {
  for (let sy = 0; sy < bottomY; sy += skyStripHeightPx) {
    const h = Math.min(skyStripHeightPx, bottomY - sy);
    const worldY = cameraTop + sy + h / 2;
    const block = (startBaselineY - worldY) / blockHeightPx;
    g.fillStyle(skyColorAtBlock(block)).fillRect(0, sy, viewport.width, h);
  }
}

/** Draw one stepped pixel-art hill ridge anchored at `towerTopScreenY`. */
function drawHillRidge(
  g: Phaser.GameObjects.Graphics,
  ridge: HillRidge,
  towerTopScreenY: number,
  bottomY: number,
) {
  const stepPx = 16;
  g.fillStyle(ridge.color);
  for (let x = 0; x < viewport.width; x += stepPx) {
    const wave =
      Math.sin(x * ridge.freq + ridge.phase) * ridge.ampPx +
      Math.cos(x * ridge.freq * 0.5 + ridge.phase) * (ridge.ampPx * 0.35);
    const topY = Math.round(towerTopScreenY - ridge.baseHeightPx + wave);
    const clippedTop = Math.max(0, topY);
    const h = bottomY - clippedTop;
    if (h > 0) g.fillRect(x, clippedTop, stepPx, h);
  }
}

/** Draw the 3-layer rolling pixel-art hills band rising above the block-25 tower rim. */
function drawHillsBand(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
  bottomY: number,
) {
  for (const ridge of hillRidges) {
    drawHillRidge(g, ridge, towerTopScreenY, bottomY);
  }
}

/** Compute smooth cloud visibility alpha across the sky zone (fades at both ends). */
function cloudAlphaAtBlock(block: number): number {
  if (block <= backdropZones.skyStartBlock || block >= cloudFadeEndBlock) {
    return 0;
  }
  const fadeIn = Math.min(1, (block - backdropZones.skyStartBlock) / 6);
  const fadeOut = Math.min(1, (cloudFadeEndBlock - block) / 14);
  return Math.min(fadeIn, fadeOut) * 0.85;
}

/** Draw drifting parallax pixel clouds across the Sky zone (`31..124` blocks). */
function drawSkyClouds(
  g: Phaser.GameObjects.Graphics,
  cameraTop: number,
  bottomY: number,
  animTicks: number,
  reducedMotion: boolean,
) {
  // Unbounded non-negative drift avoids modulo mismatch jumps against `viewport.width + cloud.w`.
  const drift = reducedMotion ? 0 : Math.max(0, animTicks) * 0.25;
  const pScroll = cameraTop * 0.45;
  const firstCell = Math.floor(pScroll / cloudCellPx) - 1;
  const lastCell = Math.floor((pScroll + bottomY) / cloudCellPx) + 1;
  for (let cell = firstCell; cell <= lastCell; cell++) {
    for (const cloud of cloudSpecs) {
      const sy = Math.round(cell * cloudCellPx + cloud.dy - pScroll);
      if (sy + cloud.h < 0 || sy - 6 >= bottomY) continue;
      const block = (startBaselineY - (cameraTop + sy)) / blockHeightPx;
      const alpha = cloudAlphaAtBlock(block);
      if (alpha <= 0) continue;
      const x =
        Math.round((cloud.x + drift) % (viewport.width + cloud.w)) - cloud.w;
      g.fillStyle(palette.cloudBody, alpha).fillRect(x, sy, cloud.w, cloud.h);
      g.fillStyle(palette.cloudHighlight, alpha).fillRect(
        x + 12,
        sy - 6,
        cloud.w - 24,
        8,
      );
    }
  }
}

/** Compute smooth space fade-in factor across `[spaceFadeStartBlock, spaceFadeEndBlock]`. */
function spaceFadeAtBlock(block: number): number {
  if (block <= spaceFadeStartBlock) return 0;
  return Math.min(
    1,
    (block - spaceFadeStartBlock) / (spaceFadeEndBlock - spaceFadeStartBlock),
  );
}

/** Compute twinkling alpha for one space star across the atmosphere-to-space transition. */
function starAlphaAt(
  block: number,
  index: number,
  animTicks: number,
  reducedMotion: boolean,
): number {
  const fadeIn = spaceFadeAtBlock(block);
  if (fadeIn <= 0) return 0;
  if (reducedMotion) return fadeIn * 0.85;
  const twinkle = 0.65 + 0.35 * Math.sin(animTicks * 0.08 + index * 1.9);
  return fadeIn * twinkle;
}

/** Draw subtle nebula ribbons and distant repeating crescent moon / ringed planet landmarks. */
function drawSpaceLandmarks(
  g: Phaser.GameObjects.Graphics,
  pScroll: number,
  cell: number,
  bottomY: number,
  fade: number,
) {
  if (fade <= 0) return;
  const sy = Math.round(cell * spaceCellPx - pScroll);
  if (sy + 140 < 0 || sy - 40 >= bottomY) return;
  const nebulaColor =
    cell % 2 === 0 ? palette.spaceNebulaA : palette.spaceNebulaB;
  const nx = Math.abs(cell * 137) % 240;
  g.fillStyle(nebulaColor, 0.7 * fade).fillRect(nx, sy + 20, 180, 48);
  if (Math.abs(cell) % 3 === 1) {
    const px = 80 + (Math.abs(cell * 97) % 280);
    g.fillStyle(palette.spacePlanetRing, 0.6 * fade).fillRect(
      px - 14,
      sy + 88,
      60,
      6,
    );
    g.fillStyle(palette.spacePlanet, 0.95 * fade).fillRect(px, sy + 76, 32, 30);
    g.fillStyle(palette.spacePlanetRing, 0.8 * fade).fillRect(
      px - 14,
      sy + 92,
      60,
      4,
    );
  } else if (Math.abs(cell) % 3 === 2) {
    const mx = 60 + (Math.abs(cell * 73) % 320);
    // Offset cutout to the upper-right so the moon reads as a crescent instead of a hollow square.
    g.fillStyle(palette.spaceMoon, 0.85 * fade).fillRect(mx, sy + 64, 24, 24);
    g.fillStyle(palette.spaceBg, 0.9 * fade).fillRect(mx + 10, sy + 64, 14, 16);
  }
}

/** Draw deep space nebula, planets, and twinkling stars for blocks `>= 128`. */
function drawSpaceLayer(
  g: Phaser.GameObjects.Graphics,
  cameraTop: number,
  bottomY: number,
  animTicks: number,
  reducedMotion: boolean,
) {
  const topBlock = (startBaselineY - cameraTop) / blockHeightPx;
  if (topBlock < spaceFadeStartBlock) return;
  const pScroll = cameraTop * 0.2;
  const firstCell = Math.floor(pScroll / spaceCellPx) - 1;
  const lastCell = Math.floor((pScroll + bottomY) / spaceCellPx) + 1;
  for (let cell = firstCell; cell <= lastCell; cell++) {
    const cellBlock =
      (startBaselineY - (cameraTop + (cell * spaceCellPx - pScroll))) /
      blockHeightPx;
    drawSpaceLandmarks(g, pScroll, cell, bottomY, spaceFadeAtBlock(cellBlock));
    for (let i = 0; i < starSpecs.length; i++) {
      const star = starSpecs[i];
      if (!star) continue;
      const sy = Math.round(cell * spaceCellPx + star.y - pScroll);
      if (sy < 0 || sy >= bottomY) continue;
      const block = (startBaselineY - (cameraTop + sy)) / blockHeightPx;
      const alpha = starAlphaAt(block, cell * 17 + i, animTicks, reducedMotion);
      if (alpha <= 0) continue;
      g.fillStyle(star.warm ? palette.spaceStarWarm : palette.spaceStar, alpha);
      g.fillRect(star.x, sy, star.s, star.s);
    }
  }
}

/**
 * Draw the ascending altitude background:
 * Original dark tower (`0..25` blocks) -> Hills (`25..31`) -> Sky (`31..131`) -> Space (`131+`).
 */
export function drawBackdrop(
  g: Phaser.GameObjects.Graphics,
  cameraTop: number,
  animTicks: number,
  reducedMotion: boolean,
) {
  const hillsBottomWorldY =
    startBaselineY - backdropZones.hillsStartBlock * blockHeightPx;
  const towerTopScreenY = Math.round(hillsBottomWorldY - cameraTop);
  if (towerTopScreenY <= 0) {
    g.fillStyle(palette.background).fillRect(
      0,
      0,
      viewport.width,
      viewport.height,
    );
    drawMasonryBackdrop(g, cameraTop);
    return;
  }
  const skyBottom = Math.min(viewport.height, towerTopScreenY);
  drawSkyGradient(g, cameraTop, skyBottom);
  drawSpaceLayer(g, cameraTop, skyBottom, animTicks, reducedMotion);
  drawSkyClouds(g, cameraTop, skyBottom, animTicks, reducedMotion);
  drawHillsBand(g, towerTopScreenY, skyBottom);
  if (towerTopScreenY < viewport.height) {
    g.fillStyle(palette.background).fillRect(
      0,
      towerTopScreenY,
      viewport.width,
      viewport.height - towerTopScreenY,
    );
    drawMasonryBackdrop(g, cameraTop, towerTopScreenY);
    g.fillStyle(palette.towerRim).fillRect(
      0,
      towerTopScreenY,
      viewport.width,
      towerRimHeightPx,
    );
  }
}
