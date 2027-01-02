import type Phaser from "phaser";
import type { Enemy, Platform } from "../events/types";
import { palette } from "./palette";

const hpBarHeightPx = 5;
const hpBarGapPx = 9;
const hpSegmentGapPx = 1;
const minHpSegmentWidthPx = 1;

/** Draw a segmented HP bar above a boss, switching to a proportional fill at very high HP. */
function drawBossHpBar(
  g: Phaser.GameObjects.Graphics,
  enemy: Enemy,
  x: number,
  y: number,
) {
  const maxHp = Math.max(1, enemy.maxHp ?? 1);
  const hp = Math.max(0, Math.min(maxHp, enemy.hp ?? maxHp));
  const barWidth = enemy.width;
  const barY = y - hpBarGapPx - hpBarHeightPx;
  g.fillStyle(palette.bossHpBg).fillRect(
    x - 1,
    barY - 1,
    barWidth + 2,
    hpBarHeightPx + 2,
  );
  const segWidth = (barWidth - hpSegmentGapPx * (maxHp - 1)) / maxHp;
  g.fillStyle(palette.bossHpFill);
  if (segWidth < minHpSegmentWidthPx) {
    // At very high Boss Rush HP, 1 px segments + gaps exceed barWidth; draw a continuous fill.
    if (hp <= 0) return;
    const fillWidth = Math.max(
      1,
      Math.min(barWidth, Math.round((hp / maxHp) * barWidth)),
    );
    g.fillRect(x, barY, fillWidth, hpBarHeightPx);
    return;
  }
  const stride = segWidth + hpSegmentGapPx;
  for (let i = 0; i < hp; i++) {
    const segX = Math.round(x + i * stride);
    const segEnd = Math.min(
      x + barWidth,
      Math.round(x + i * stride + segWidth),
    );
    // Rounding start and end independently prevents half-pixel widths from overflowing barWidth.
    g.fillRect(segX, barY, Math.max(1, segEnd - segX), hpBarHeightPx);
  }
}

/** Draw the Stage-1 horned armored Big Boss (`68×56`). */
function drawBigBoss(
  g: Phaser.GameObjects.Graphics,
  enemy: Enemy,
  x: number,
  y: number,
) {
  const { width, height } = enemy;
  const stride = Math.round(enemy.x / 8) % 2 === 0 ? 2 : 0;
  // Horned crown
  g.fillStyle(palette.totemGold)
    .fillRect(x + 8, y - 6, 8, 8)
    .fillRect(x + width - 16, y - 6, 8, 8)
    .fillRect(x + 12, y - 2, width - 24, 5);
  // Armored torso & highlights
  g.fillStyle(palette.bossShadow).fillRect(x, y + height - 10, width, 10);
  g.fillStyle(palette.bossBody).fillRect(x, y + 4, width, height - 12);
  g.fillStyle(palette.bossHighlight).fillRect(x + 6, y + 6, width - 12, 6);
  // Heavy feet
  g.fillStyle(palette.bossShadow)
    .fillRect(x + 8, y + height - 8 + stride, 16, 8 - stride)
    .fillRect(x + width - 24, y + height - 6 - stride, 16, 6 + stride);
  // Directional bold eyes
  const shift = Math.sign(enemy.vx) * 3;
  g.fillStyle(palette.enemyEye)
    .fillRect(x + 16 + shift, y + 20, 8, 8)
    .fillRect(x + width - 24 + shift, y + 20, 8, 8);
  g.fillStyle(palette.totemHighlight)
    .fillRect(x + 18 + shift, y + 22, 3, 3)
    .fillRect(x + width - 22 + shift, y + 22, 3, 3);
}

/** Draw the Stage-2 spiked Medium Boss (`44×38`). */
function drawMidBoss(
  g: Phaser.GameObjects.Graphics,
  enemy: Enemy,
  x: number,
  y: number,
) {
  const { width, height } = enemy;
  const stride = Math.round(enemy.x / 6) % 2 === 0 ? 1 : 0;
  // Spiked crown crest
  g.fillStyle(palette.totemGold)
    .fillRect(x + 6, y - 4, 6, 6)
    .fillRect(x + width / 2 - 3, y - 5, 6, 7)
    .fillRect(x + width - 12, y - 4, 6, 6);
  // Coral body & shadow
  g.fillStyle(palette.bossMidShadow).fillRect(x, y + height - 7, width, 7);
  g.fillStyle(palette.bossMidBody).fillRect(x, y + 3, width, height - 9);
  g.fillStyle(palette.enemyCrown).fillRect(x + 4, y + 4, width - 8, 4);
  // Animated feet
  g.fillStyle(palette.bossMidShadow)
    .fillRect(x + 5, y + height - 6 + stride, 10, 6 - stride)
    .fillRect(x + width - 15, y + height - 5 - stride, 10, 5 + stride);
  // Eyes
  const shift = Math.sign(enemy.vx) * 2;
  g.fillStyle(palette.enemyEye)
    .fillRect(x + 10 + shift, y + 14, 6, 6)
    .fillRect(x + width - 16 + shift, y + 14, 6, 6);
}

/** Apply each host platform's drop-in offset to its enemies so they descend together. */
export function syncEnemiesWithDrops(
  enemies: readonly Enemy[],
  platforms: readonly Platform[],
  getDropOffset: (platformId: number) => number,
): Enemy[] {
  return enemies.map((enemy) => {
    if (enemy.kind === "roller") return enemy;
    const host = platforms.find(
      (p) => p.kind === "normal" && p.y === enemy.y + enemy.height,
    );
    const dropY = host ? getDropOffset(host.id) : 0;
    return dropY === 0 ? enemy : { ...enemy, y: enemy.y + dropY };
  });
}

/** Draw a Stage-1 or Stage-2 boss enemy with its segmented HP bar above. */
export function drawBossEnemy(
  g: Phaser.GameObjects.Graphics,
  enemy: Enemy,
  x: number,
  y: number,
) {
  if (enemy.kind === "bossBig") drawBigBoss(g, enemy, x, y);
  else drawMidBoss(g, enemy, x, y);
  drawBossHpBar(g, enemy, x, y);
}
