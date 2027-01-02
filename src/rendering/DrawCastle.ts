import type Phaser from "phaser";
import { playableMaxX, playableMinX, wallWidthPx } from "../config";
import { palette } from "./palette";

/** Height of the tallest castle silhouette elements above `towerTopScreenY` (turret + merlon + pennant). */
const turretWidthPx = 56;
const turretHeightPx = 34;
const turretMerlonWidthPx = 12;
const turretMerlonHeightPx = 10;
const turretMerlonGapPx = 10;
const flagPoleHeightPx = 12;
export const castleCrownHeightPx =
  turretHeightPx + turretMerlonHeightPx + flagPoleHeightPx;

/** Depth of the stone parapet facade extending below `towerTopScreenY`. */
export const castleFacadeDepthPx = 36;

const merlonWidthPx = 24;
const merlonHeightPx = 16;
const merlonGapPx = 16;
const merlonCount = 9;
const parapetSideMarginPx = 6;
const corniceHeightPx = 6;
const bevelHeightPx = 2;
const flagWavePeriodTicks = 12;

/** Draw one cross-bar recessed arrow-slit window centered horizontally at `cx`. */
function drawArrowSlit(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  topY: number,
  height: number,
) {
  g.fillStyle(palette.castleSlit)
    .fillRect(cx - 2, topY, 4, height)
    .fillRect(cx - 5, topY + Math.floor(height * 0.35), 10, 3);
}

/** Draw the stone parapet facade, cornice bevel, brick seams, and arrow-slit windows. */
function drawParapetFacade(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
) {
  const innerWidth = playableMaxX - playableMinX;
  g.fillStyle(palette.wallMortar).fillRect(
    playableMinX,
    towerTopScreenY,
    innerWidth,
    castleFacadeDepthPx,
  );
  g.fillStyle(palette.towerRim).fillRect(
    playableMinX,
    towerTopScreenY,
    innerWidth,
    corniceHeightPx,
  );
  g.fillStyle(palette.castleBevel).fillRect(
    playableMinX,
    towerTopScreenY,
    innerWidth,
    bevelHeightPx,
  );
  // Subtle vertical masonry joints along the lower parapet stone band.
  g.fillStyle(palette.towerRim);
  for (let x = playableMinX + 24; x < playableMaxX; x += 24) {
    g.fillRect(x, towerTopScreenY + corniceHeightPx + 2, 1, 24);
  }
  const innerLeft = playableMinX + turretWidthPx + parapetSideMarginPx;
  const slitStride = (merlonWidthPx + merlonGapPx) * 2;
  for (let i = 0; i < 5; i++) {
    const cx = innerLeft + Math.floor(merlonWidthPx / 2) + i * slitStride;
    drawArrowSlit(g, cx, towerTopScreenY + 12, 16);
  }
}

/** Draw 9 symmetric crenellated stone merlons with open embrasures between the watchtowers. */
function drawBattlements(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
) {
  const startX = playableMinX + turretWidthPx + parapetSideMarginPx;
  const y = towerTopScreenY - merlonHeightPx;
  const stride = merlonWidthPx + merlonGapPx;
  for (let i = 0; i < merlonCount; i++) {
    const x = startX + i * stride;
    g.fillStyle(palette.towerRim).fillRect(x, y, merlonWidthPx, merlonHeightPx);
    g.fillStyle(palette.castleBevel).fillRect(
      x,
      y,
      merlonWidthPx,
      bevelHeightPx,
    );
    g.fillStyle(palette.wallMortar)
      .fillRect(
        x + merlonWidthPx - 2,
        y + bevelHeightPx,
        2,
        merlonHeightPx - bevelHeightPx,
      )
      .fillRect(x, towerTopScreenY - 2, merlonWidthPx, 2);
  }
}

/** Draw a small muted crimson pennant atop a turret pole, fluttering unless reducedMotion is on. */
function drawPennant(
  g: Phaser.GameObjects.Graphics,
  poleX: number,
  turretRoofY: number,
  dir: 1 | -1,
  animTicks: number,
  reducedMotion: boolean,
) {
  const poleTopY = turretRoofY - flagPoleHeightPx;
  g.fillStyle(palette.castleBevel).fillRect(
    poleX,
    poleTopY,
    2,
    flagPoleHeightPx,
  );
  const wave = reducedMotion
    ? 0
    : Math.floor(animTicks / flagWavePeriodTicks) % 2 === 0
      ? -1
      : 1;
  const tipStartX = dir === 1 ? poleX + 2 : poleX - 8;
  const tailX = dir === 1 ? poleX + 10 : poleX - 14;
  g.fillStyle(palette.castleBanner)
    .fillRect(tipStartX, poleTopY, 8, 6)
    .fillRect(tailX, poleTopY + 2 + wave, 6, 4);
}

/** Draw 3 flush mini-merlons atop one flanking corner watchtower. */
function drawTurretMerlons(
  g: Phaser.GameObjects.Graphics,
  x: number,
  merlonY: number,
) {
  for (let i = 0; i < 3; i++) {
    const mx = x + i * (turretMerlonWidthPx + turretMerlonGapPx);
    g.fillStyle(palette.towerRim).fillRect(
      mx,
      merlonY,
      turretMerlonWidthPx,
      turretMerlonHeightPx,
    );
    g.fillStyle(palette.castleBevel).fillRect(
      mx,
      merlonY,
      turretMerlonWidthPx,
      bevelHeightPx,
    );
  }
}

/** Draw one flanking corner watchtower with 3 mini-merlons, arrow slit, and pennant. */
function drawTurret(
  g: Phaser.GameObjects.Graphics,
  x: number,
  towerTopScreenY: number,
  dir: 1 | -1,
  animTicks: number,
  reducedMotion: boolean,
) {
  const bodyTopY = towerTopScreenY - turretHeightPx;
  const totalHeight = turretHeightPx + castleFacadeDepthPx;
  g.fillStyle(palette.towerRim).fillRect(
    x,
    bodyTopY,
    turretWidthPx,
    totalHeight,
  );
  g.fillStyle(palette.castleBevel).fillRect(
    x,
    bodyTopY,
    turretWidthPx,
    bevelHeightPx,
  );
  g.fillStyle(palette.wallMortar).fillRect(
    x + (dir === 1 ? turretWidthPx - 4 : 0),
    bodyTopY,
    4,
    totalHeight,
  );
  const merlonY = bodyTopY - turretMerlonHeightPx;
  drawTurretMerlons(g, x, merlonY);
  drawArrowSlit(g, x + Math.floor(turretWidthPx / 2), bodyTopY + 12, 20);
  drawPennant(
    g,
    x + Math.floor(turretWidthPx / 2) - 1,
    merlonY,
    dir,
    animTicks,
    reducedMotion,
  );
}

/**
 * Draw the pixel-art castle roofline capping the Original dark tower at block `25`.
 * Positioned strictly inside `[wallWidthPx, viewport.width - wallWidthPx]`.
 */
export function drawCastleTop(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
  animTicks: number,
  reducedMotion: boolean,
) {
  drawParapetFacade(g, towerTopScreenY);
  drawBattlements(g, towerTopScreenY);
  drawTurret(g, wallWidthPx, towerTopScreenY, 1, animTicks, reducedMotion);
  drawTurret(
    g,
    playableMaxX - turretWidthPx,
    towerTopScreenY,
    -1,
    animTicks,
    reducedMotion,
  );
}
