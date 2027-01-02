import type Phaser from "phaser";
import { platformSpikeConfig, viewport, wallWidthPx } from "../config";
import type { Enemy, Events, Platform } from "../events/types";
import { drawBossEnemy } from "./DrawBoss";
import { drawRollerEnemy, rollerSpikeTipLengthPx } from "./DrawRoller";
import { palette } from "./palette";

export { palette };

export const spikeHeightPx = platformSpikeConfig.heightPx;
const bossTopMarginPx = 20;
const patrolTopMarginPx = 4;
const invulnerabilityBlinkTicks = 4;
const spikeWidthPx = 12;
const masonrySpacingY = 96;
const masonryBrickHeightPx = 22;
const brickHeightPx = 20;

export type PlayerFrame = Events["renderPlayer"];

/** Draw world-locked stone masonry bricks (`1.0x` scroll), omitting whole bricks above `minWorldY`. */
export function drawMasonryBackdrop(
  graphics: Phaser.GameObjects.Graphics,
  cameraTop: number,
  minWorldY = Number.NEGATIVE_INFINITY,
) {
  const firstRow = Math.floor((cameraTop - masonrySpacingY) / masonrySpacingY);
  const lastRow = Math.ceil((cameraTop + viewport.height) / masonrySpacingY);
  graphics.fillStyle(palette.masonry);
  const bricks = [
    { x: 28, dy: 0, w: 52 },
    { x: 204, dy: 32, w: 68 },
    { x: 368, dy: 12, w: 58 },
  ];
  for (let row = firstRow; row <= lastRow; row++) {
    for (const brick of bricks) {
      const worldY = row * masonrySpacingY + brick.dy;
      if (worldY < minWorldY) continue;
      const by = Math.round(worldY - cameraTop);
      if (by + masonryBrickHeightPx <= 0 || by >= viewport.height) continue;
      graphics.fillRect(brick.x, by, brick.w, masonryBrickHeightPx);
    }
  }
}

/** Draw a row of upward hazard spikes spanning `width` px starting at `(startX, y)`. */
function drawSpikesRow(
  g: Phaser.GameObjects.Graphics,
  startX: number,
  y: number,
  width: number,
) {
  for (let offset = 0; offset + spikeWidthPx <= width; offset += spikeWidthPx) {
    const left = startX + offset;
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

/** Draw a beveled Normal stone ledge with optional localized surface spikes. */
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
  if (!p.spikes) return;
  const sx = x + p.spikes.offsetX;
  const sw = p.spikes.width;
  g.fillStyle(palette.dangerousFill).fillRect(sx, y, sw, 4);
  g.fillStyle(palette.dangerousStripe);
  for (let offset = 0; offset + 4 <= sw; offset += 8) {
    g.fillRect(sx + offset, y, 4, 4);
  }
  drawSpikesRow(g, sx, y, sw);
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
  drawSpikesRow(g, x, y, p.width);
}

/** Draw one patrolling enemy with gold crown and stride animation. */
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
  g.fillStyle(palette.enemyCrown).fillRect(x + 1, y, enemy.width - 2, 4);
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

/** Return vertical cull padding above/below an enemy sprite based on its silhouette. */
function enemyTopMargin(kind: Enemy["kind"]): number {
  if (kind === "bossBig" || kind === "bossMid") return bossTopMarginPx;
  return kind === "roller" ? rollerSpikeTipLengthPx : patrolTopMarginPx;
}

/** Draw all visible patrolling, rolling, and boss enemies. */
export function drawEnemies(
  g: Phaser.GameObjects.Graphics,
  enemies: readonly Enemy[],
  cameraTop: number,
  sx: number,
  sy: number,
  reducedMotion = false,
) {
  for (const enemy of enemies) {
    const x = Math.round(enemy.x) + sx;
    const y = Math.round(enemy.y - cameraTop) + sy;
    const topMargin = enemyTopMargin(enemy.kind);
    if (y + enemy.height < -topMargin || y - topMargin > viewport.height)
      continue;
    if (enemy.kind === "bossBig" || enemy.kind === "bossMid") {
      drawBossEnemy(g, enemy, x, y);
    } else if (enemy.kind === "roller") {
      drawRollerEnemy(g, enemy, x, y, reducedMotion);
    } else {
      drawSingleEnemy(g, enemy, x, y);
    }
  }
}

/** Draw the golden invulnerability outline (blinking unless reducedMotion is active). */
function drawRescueAura(
  g: Phaser.GameObjects.Graphics,
  player: PlayerFrame,
  x: number,
  y: number,
  reducedMotion: boolean,
) {
  if (player.invulnerableTicks <= 0 || !player.alive) return;
  const blinkOn =
    Math.floor(player.invulnerableTicks / invulnerabilityBlinkTicks) % 2 === 0;
  if (!reducedMotion && !blinkOn) return;
  g.lineStyle(2, palette.rescueAura).strokeRect(
    x - 2,
    y - 2,
    player.width + 4,
    player.height + 4,
  );
}

/** Draw the player character with visor eyes, shade, fast-fall trail, and rescue aura. */
export function drawPlayer(
  g: Phaser.GameObjects.Graphics,
  player: PlayerFrame,
  cameraTop: number,
  sx: number,
  sy: number,
  reducedMotion = false,
) {
  const x = Math.round(player.x) + sx;
  const y = Math.round(player.y - cameraTop) + sy;
  drawRescueAura(g, player, x, y, reducedMotion);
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

/** Draw the bottom danger band once the camera has climbed above the starting floor. */
export function drawDangerEdge(g: Phaser.GameObjects.Graphics) {
  const { width, height } = viewport;
  g.fillStyle(palette.dangerBand).fillRect(0, height - 8, width, 8);
  g.fillStyle(palette.dangerLine).fillRect(0, height - 4, width, 4);
}
