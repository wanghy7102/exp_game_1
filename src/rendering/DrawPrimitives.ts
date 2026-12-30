import type Phaser from "phaser";
import { viewport, wallWidthPx } from "../config";
import type { Enemy, Events, Platform } from "../events/types";
import { palette } from "./palette";

export { palette };

export const spikeHeightPx = 9;
export const checkpointFlagHeightPx = 32;
const helmetTopOffsetPx = 5;
const spikeWidthPx = 12;
const masonrySpacingY = 96;
const brickHeightPx = 20;

export type PlayerFrame = Events["renderPlayer"];

/** Draw subtle parallax masonry rectangles for vertical motion readability. */
export function drawMasonryBackdrop(
  graphics: Phaser.GameObjects.Graphics,
  cameraTop: number,
) {
  const parallaxOffset = Math.round((-cameraTop * 0.35) % masonrySpacingY);
  graphics.fillStyle(palette.masonry);
  for (
    let y = parallaxOffset - masonrySpacingY;
    y < viewport.height + masonrySpacingY;
    y += masonrySpacingY
  ) {
    graphics.fillRect(28, y, 52, 22);
    graphics.fillRect(204, y + 32, 68, 22);
    graphics.fillRect(368, y + 12, 58, 22);
  }
}

/** Draw a beveled Normal stone ledge with subtle brick joint seams. */
export function drawNormalPlatform(
  g: Phaser.GameObjects.Graphics,
  p: Platform,
  x: number,
  y: number,
) {
  g.fillStyle(palette.platformShadow).fillRect(x, y + 4, p.width, p.height - 4);
  g.fillStyle(palette.platformFill).fillRect(x, y, p.width, p.height - 3);
  g.fillStyle(palette.platformCap).fillRect(x, y, p.width, 4);
  g.lineStyle(1, palette.platformShadow);
  for (let offset = 24; offset < p.width; offset += 24) {
    g.lineBetween(x + offset, y + 4, x + offset, y + p.height);
  }
}

/** Draw a Bouncy pad with spring coils, bright cap, and rebound compression. */
export function drawBouncyPlatform(
  g: Phaser.GameObjects.Graphics,
  p: Platform,
  x: number,
  y: number,
  pressed: boolean,
) {
  const press = pressed ? 3 : 0;
  g.fillStyle(palette.bouncyFill).fillRect(
    x,
    y + press,
    p.width,
    p.height - press,
  );
  g.fillStyle(palette.bouncyCap).fillRect(x, y + press, p.width, 4);
  const midX = x + Math.round(p.width / 2);
  g.lineStyle(2, palette.bouncyCoil);
  g.lineBetween(midX - 8, y + press - 1, midX, y + press - 6);
  g.lineBetween(midX, y + press - 6, midX + 8, y + press - 1);
}

/** Draw an always-lethal Dangerous platform with hazard stripes and spikes. */
export function drawDangerousPlatform(
  g: Phaser.GameObjects.Graphics,
  p: Platform,
  x: number,
  y: number,
) {
  g.fillStyle(palette.dangerousFill).fillRect(x, y, p.width, p.height);
  g.fillStyle(palette.dangerousStripe);
  for (let offset = 0; offset + 8 <= p.width; offset += 16) {
    g.fillRect(x + offset, y, 8, p.height);
  }
  for (
    let offset = 0;
    offset + spikeWidthPx <= p.width;
    offset += spikeWidthPx
  ) {
    const left = x + offset;
    g.fillStyle(palette.spikeBase).fillTriangle(
      left,
      y,
      left + spikeWidthPx / 2,
      y - spikeHeightPx,
      left + spikeWidthPx,
      y,
    );
    g.fillStyle(palette.spikeTip).fillRect(
      left + spikeWidthPx / 2 - 1,
      y - spikeHeightPx,
      2,
      3,
    );
  }
}

/** Draw a stepped metallic steel helmet and red crest atop a helmeted enemy. */
function drawEnemyHelmet(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
) {
  g.fillStyle(palette.helmetRim).fillRect(x - 1, y + 3, width + 2, 4);
  g.fillStyle(palette.helmetShell).fillRect(x + 1, y - 2, width - 2, 6);
  g.fillStyle(palette.helmetHighlight).fillRect(x + 4, y - 1, 6, 3);
  g.fillStyle(palette.helmetCrest).fillRect(x + width / 2 - 2, y - 5, 4, 4);
}

/** Draw one patrolling enemy with gold crown or metallic helmet and stride animation. */
function drawSingleEnemy(
  g: Phaser.GameObjects.Graphics,
  enemy: Enemy,
  x: number,
  y: number,
) {
  g.fillStyle(palette.enemyShadow).fillRect(
    x,
    y + enemy.height - 5,
    enemy.width,
    5,
  );
  g.fillStyle(palette.enemyBody).fillRect(
    x,
    y + 3,
    enemy.width,
    enemy.height - 6,
  );
  if (enemy.kind === "helmet") drawEnemyHelmet(g, x, y, enemy.width);
  else g.fillStyle(palette.enemyCrown).fillRect(x + 1, y, enemy.width - 2, 4);
  const stride = Math.round(enemy.x / 6) % 2 === 0 ? 1 : 0;
  g.fillStyle(palette.enemyShadow)
    .fillRect(x + 3, y + enemy.height - 4 + stride, 6, 4 - stride)
    .fillRect(
      x + enemy.width - 9,
      y + enemy.height - 3 - stride,
      6,
      3 + stride,
    );
  const shift = Math.sign(enemy.vx) * 2;
  g.fillStyle(palette.enemyEye)
    .fillRect(x + 6 + shift, y + 8, 4, 4)
    .fillRect(x + 18 + shift, y + 8, 4, 4);
}

/** Draw all visible patrolling enemies with crown or helmet and animated feet. */
export function drawEnemies(
  g: Phaser.GameObjects.Graphics,
  enemies: readonly Enemy[],
  cameraTop: number,
  sx: number,
  sy: number,
) {
  for (const enemy of enemies) {
    const x = Math.round(enemy.x) + sx;
    const y = Math.round(enemy.y - cameraTop) + sy;
    if (
      y + enemy.height < -helmetTopOffsetPx ||
      y - helmetTopOffsetPx > viewport.height
    )
      continue;
    drawSingleEnemy(g, enemy, x, y);
  }
}

/** Draw the player character with visor eyes, shade, and fast-fall trail. */
export function drawPlayer(
  g: Phaser.GameObjects.Graphics,
  player: PlayerFrame,
  cameraTop: number,
  sx: number,
  sy: number,
) {
  const x = Math.round(player.x) + sx;
  const y = Math.round(player.y - cameraTop) + sy;
  if (player.fastFalling && player.alive) {
    g.fillStyle(palette.playerTuft)
      .fillRect(x + 4, y - 10, 2, 8)
      .fillRect(x + 22, y - 14, 2, 12);
  }
  const body = !player.alive ? palette.playerDead : palette.playerBody;
  g.fillStyle(body).fillRect(x, y, player.width, player.height);
  if (player.alive) {
    g.fillStyle(palette.playerShade).fillRect(
      x,
      y + player.height - 8,
      player.width,
      8,
    );
    g.fillStyle(palette.playerTuft).fillRect(x + 3, y + 2, player.width - 6, 3);
  }
  const shift = Math.sign(player.vx) * 2;
  g.fillStyle(palette.playerEye)
    .fillRect(x + 6 + shift, y + 10, 4, 5)
    .fillRect(x + 18 + shift, y + 10, 4, 5);
}

/** Draw textured solid brick rails along the exact left/right physics walls. */
export function drawWalls(g: Phaser.GameObjects.Graphics, cameraTop: number) {
  const { width, height } = viewport;
  g.fillStyle(palette.wallBase)
    .fillRect(0, 0, wallWidthPx, height)
    .fillRect(width - wallWidthPx, 0, wallWidthPx, height);
  g.fillStyle(palette.wallMortar);
  const offset = Math.round(-cameraTop) % brickHeightPx;
  for (
    let y = offset - brickHeightPx;
    y < height + brickHeightPx;
    y += brickHeightPx
  ) {
    g.fillRect(0, y, wallWidthPx, 2).fillRect(
      width - wallWidthPx,
      y + 10,
      wallWidthPx,
      2,
    );
  }
  g.fillStyle(palette.wallEdge)
    .fillRect(wallWidthPx - 1, 0, 1, height)
    .fillRect(width - wallWidthPx, 0, 1, height);
}

/** Draw the centered checkpoint flagpole and pennant above a checkpoint deck. */
function drawCheckpointFlag(
  g: Phaser.GameObjects.Graphics,
  poleX: number,
  deckY: number,
  activated: boolean,
) {
  const poleTop = deckY - checkpointFlagHeightPx;
  g.fillStyle(palette.flagPole).fillRect(
    poleX - 1,
    poleTop,
    3,
    checkpointFlagHeightPx,
  );
  const flagColor = activated ? palette.flagActive : palette.flagInactive;
  g.fillStyle(flagColor).fillTriangle(
    poleX + 2,
    poleTop,
    poleX + 20,
    poleTop + 7,
    poleX + 2,
    poleTop + 14,
  );
  g.fillStyle(palette.checkpointCap).fillRect(poleX - 2, poleTop - 2, 5, 4);
}

/** Draw a full-width Normal-styled Checkpoint deck with a centered flagpole on top. */
export function drawCheckpointPlatform(
  g: Phaser.GameObjects.Graphics,
  p: Platform,
  x: number,
  y: number,
  activated: boolean,
) {
  drawNormalPlatform(g, p, x, y);
  drawCheckpointFlag(g, x + Math.round(p.width / 2), y, activated);
}

/** Draw the bottom danger band once the camera has climbed above the starting floor. */
export function drawDangerEdge(g: Phaser.GameObjects.Graphics) {
  const { width, height } = viewport;
  g.fillStyle(palette.dangerBand).fillRect(0, height - 8, width, 8);
  g.fillStyle(palette.dangerLine).fillRect(0, height - 4, width, 4);
}
