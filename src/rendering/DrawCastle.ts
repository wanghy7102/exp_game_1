import type Phaser from "phaser";
import { playableMaxX, playableMinX } from "../config";
import { palette } from "./palette";

/** Dimensions defining the tallest castle silhouette elements above `towerTopScreenY`. */
const turretWidthPx = 56;
const turretHeightPx = 34;
const turretMerlonWidthPx = 12;
const turretMerlonHeightPx = 10;
const turretMerlonGapPx = 10;
const flagPoleHeightPx = 12;
export const castleCrownHeightPx =
  turretHeightPx + turretMerlonHeightPx + flagPoleHeightPx;

/** Stepped stone quoins descending from each watchtower's inner edge into the dark shaft. */
const turretQuoinSteps = [
  { dy: 6, h: 8, w: 6, step: 0, color: palette.wallMortar },
  { dy: 14, h: 8, w: 4, step: 6, color: palette.wallMortar },
  { dy: 22, h: 8, w: 4, step: 10, color: palette.masonry },
  { dy: 30, h: 6, w: 10, step: 14, color: palette.masonry },
] as const;

/** Depth of the stone corbels, slits, and turret quoins extending below `towerTopScreenY`. */
export const castleFacadeDepthPx = Math.max(
  ...turretQuoinSteps.map((q) => q.dy + q.h),
);

const merlonWidthPx = 24;
const merlonHeightPx = 16;
const merlonGapPx = 16;
const merlonCount = 9;
const parapetSideMarginPx = 6;
const bevelHeightPx = 2;
const rimHeightPx = 2;
const moldingOffsetY = bevelHeightPx + rimHeightPx;
const moldingHeightPx = 2;
const flagWavePeriodTicks = 12;

/** Draw a stone sill ledge capping an open embrasure gap between merlons. */
function drawEmbrasureSill(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
) {
  g.fillStyle(palette.castleBevel).fillRect(x, y, width, bevelHeightPx);
  g.fillStyle(palette.towerRim).fillRect(
    x,
    y + bevelHeightPx,
    width,
    rimHeightPx,
  );
}

/** Draw one dark-stone merlon framed along its top and side edges so it blends into the shaft below. */
function drawFramedMerlon(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  accent: { dx: number; dy: number; w: number; h: number },
) {
  const sideHeight = height - bevelHeightPx;
  g.fillStyle(palette.background).fillRect(x, y, width, height);
  g.fillStyle(palette.masonry).fillRect(
    x + accent.dx,
    y + accent.dy,
    accent.w,
    accent.h,
  );
  g.fillStyle(palette.castleBevel).fillRect(x, y, width, bevelHeightPx);
  g.fillStyle(palette.towerRim)
    .fillRect(x, y + bevelHeightPx, width, rimHeightPx)
    .fillRect(x, y + bevelHeightPx, 1, sideHeight)
    .fillRect(x + width - 1, y + bevelHeightPx, 1, sideHeight);
}

/** Draw one cross-bar recessed arrow-slit window framed by subtle stone lintel and sill. */
function drawArrowSlit(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  topY: number,
  height: number,
) {
  g.fillStyle(palette.masonry).fillRect(cx - 4, topY - 1, 8, 1);
  g.fillStyle(palette.castleSlit)
    .fillRect(cx - 2, topY, 4, height)
    .fillRect(cx - 5, topY + Math.floor(height * 0.35), 10, 3);
  g.fillStyle(palette.wallMortar).fillRect(cx - 4, topY + height, 8, 1);
}

/** Draw the inner parapet stringcourse, centered stepped corbel brackets, and recessed arrow slits. */
function drawParapetFacade(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
) {
  const innerLeft = playableMinX + turretWidthPx;
  const innerWidth = playableMaxX - playableMinX - turretWidthPx * 2;
  // Let the original dark tower shaft and parallax masonry show through below towerTopScreenY.
  g.fillStyle(palette.wallMortar).fillRect(
    innerLeft,
    towerTopScreenY + moldingOffsetY,
    innerWidth,
    moldingHeightPx,
  );
  // 17 brackets spaced 20 px apart span 330 px; starting at +13 gives exact 13 px side margins.
  const corbelY = towerTopScreenY + moldingOffsetY + moldingHeightPx;
  for (let x = innerLeft + 13; x + 10 <= innerLeft + innerWidth; x += 20) {
    g.fillStyle(palette.wallMortar).fillRect(x, corbelY, 10, 4);
    g.fillStyle(palette.masonry).fillRect(x + 2, corbelY + 4, 6, 3);
  }
  const merlonStartX = innerLeft + parapetSideMarginPx;
  const slitStride = (merlonWidthPx + merlonGapPx) * 2;
  for (let i = 0; i < 5; i++) {
    const cx = merlonStartX + Math.floor(merlonWidthPx / 2) + i * slitStride;
    drawArrowSlit(g, cx, towerTopScreenY + 16, 16);
  }
}

/** Draw 9 crenellated dark-stone merlons with stone-framed embrasure sills between watchtowers. */
function drawBattlements(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
) {
  const innerLeft = playableMinX + turretWidthPx;
  const startX = innerLeft + parapetSideMarginPx;
  const y = towerTopScreenY - merlonHeightPx;
  const stride = merlonWidthPx + merlonGapPx;
  drawEmbrasureSill(g, innerLeft, towerTopScreenY, parapetSideMarginPx);
  drawEmbrasureSill(
    g,
    playableMaxX - turretWidthPx - parapetSideMarginPx,
    towerTopScreenY,
    parapetSideMarginPx,
  );
  for (let i = 0; i < merlonCount; i++) {
    const x = startX + i * stride;
    const accentDx = i % 2 === 0 ? 4 : 10;
    drawFramedMerlon(g, x, y, merlonWidthPx, merlonHeightPx, {
      dx: accentDx,
      dy: 7,
      w: 10,
      h: 5,
    });
    if (i < merlonCount - 1) {
      drawEmbrasureSill(g, x + merlonWidthPx, towerTopScreenY, merlonGapPx);
    }
  }
}

/** Draw a small muted crimson pennant atop a turret pole, fluttering unless reducedMotion is on. */
function drawPennant(
  g: Phaser.GameObjects.Graphics,
  poleX: number,
  poleBaseY: number,
  dir: 1 | -1,
  animTicks: number,
  reducedMotion: boolean,
) {
  const poleTopY = poleBaseY - flagPoleHeightPx;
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

/** Draw 3 flush dark-stone mini-merlons and open sills atop one flanking corner watchtower. */
function drawTurretMerlons(
  g: Phaser.GameObjects.Graphics,
  x: number,
  merlonY: number,
) {
  const roofY = merlonY + turretMerlonHeightPx;
  for (let i = 0; i < 3; i++) {
    const mx = x + i * (turretMerlonWidthPx + turretMerlonGapPx);
    drawFramedMerlon(
      g,
      mx,
      merlonY,
      turretMerlonWidthPx,
      turretMerlonHeightPx,
      {
        dx: 2,
        dy: 5,
        w: 8,
        h: 3,
      },
    );
    if (i < 2) {
      drawEmbrasureSill(g, mx + turretMerlonWidthPx, roofY, turretMerlonGapPx);
    }
  }
}

/** Draw the stepped stone corbel molding and tapered quoins connecting a watchtower into the shaft. */
function drawTurretCorbelBase(
  g: Phaser.GameObjects.Graphics,
  x: number,
  towerTopScreenY: number,
  dir: 1 | -1,
) {
  const moldingY = towerTopScreenY + moldingOffsetY;
  g.fillStyle(palette.wallMortar).fillRect(
    x,
    moldingY,
    turretWidthPx,
    moldingHeightPx,
  );
  // 3 corbels spaced 16 px apart span 42 px inside 56 px; starting at +7 centers both margins at 7 px.
  const corbelY = moldingY + moldingHeightPx;
  g.fillStyle(palette.masonry);
  for (let offset = 7; offset <= 39; offset += 16) {
    g.fillRect(x + offset, corbelY, 10, 4);
  }
  for (const q of turretQuoinSteps) {
    const qx = dir === 1 ? x + turretWidthPx - q.step - q.w : x + q.step;
    g.fillStyle(q.color).fillRect(qx, towerTopScreenY + q.dy, q.w, q.h);
  }
}

/** Draw one flanking corner watchtower connected seamlessly into the original dark tower stone. */
function drawTurret(
  g: Phaser.GameObjects.Graphics,
  x: number,
  towerTopScreenY: number,
  dir: 1 | -1,
  animTicks: number,
  reducedMotion: boolean,
) {
  const bodyTopY = towerTopScreenY - turretHeightPx;
  g.fillStyle(palette.background).fillRect(
    x,
    bodyTopY,
    turretWidthPx,
    turretHeightPx,
  );
  g.fillStyle(palette.masonry)
    .fillRect(x + 6, bodyTopY + 8, 12, 8)
    .fillRect(x + 38, bodyTopY + 20, 12, 8);
  const edgeX = dir === 1 ? x + turretWidthPx - 2 : x;
  const backingX = dir === 1 ? x + turretWidthPx - 4 : x + 2;
  const trimHeight = turretHeightPx + moldingOffsetY;
  g.fillStyle(palette.wallMortar).fillRect(backingX, bodyTopY, 2, trimHeight);
  g.fillStyle(palette.towerRim).fillRect(edgeX, bodyTopY, 2, trimHeight);
  drawTurretCorbelBase(g, x, towerTopScreenY, dir);
  const merlonY = bodyTopY - turretMerlonHeightPx;
  drawTurretMerlons(g, x, merlonY);
  drawArrowSlit(g, x + Math.floor(turretWidthPx / 2), bodyTopY + 11, 18);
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
 * Positioned strictly inside `[playableMinX, playableMaxX]`.
 */
export function drawCastleTop(
  g: Phaser.GameObjects.Graphics,
  towerTopScreenY: number,
  animTicks: number,
  reducedMotion: boolean,
) {
  drawParapetFacade(g, towerTopScreenY);
  drawBattlements(g, towerTopScreenY);
  drawTurret(g, playableMinX, towerTopScreenY, 1, animTicks, reducedMotion);
  drawTurret(
    g,
    playableMaxX - turretWidthPx,
    towerTopScreenY,
    -1,
    animTicks,
    reducedMotion,
  );
}
