import type Phaser from "phaser";
import {
  blockHeightPx,
  startBaselineY,
  viewport,
  wallWidthPx,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, Platform } from "../events/types";

const colors = {
  background: 0x101d32,
  blockLine: 0x1c304f,
  majorBlockLine: 0x2d4a75,
  wall: 0x263f63,
  wallEdge: 0x4c719e,
  platformFill: 0x9fb8d1,
  platformCap: 0xd7e6f5,
  bouncyFill: 0x2a7a58,
  bouncyCap: 0x62f5a9,
  bouncyCoil: 0xd8ffe8,
  dangerousFill: 0x70242c,
  dangerousStripe: 0xff6b6b,
  spikeTip: 0xffd1d1,
  enemyBody: 0xe6843c,
  enemyCrown: 0xffd166,
  enemyEye: 0x140d09,
  playerBody: 0x72ebd9,
  playerFastFall: 0xb7fff4,
  playerDead: 0x7e8f9e,
  playerEye: 0x081321,
  dangerLine: 0xff6b6b,
} as const;

const capHeightPx = 4;
const dangerLineHeightPx = 4;
const majorBlockInterval = 5;
const eyeSizePx = 4;
const eyeOffsetY = 9;
const leftEyeOffsetX = 6;
const rightEyeOffsetX = 18;
const facingShiftPx = 2;
const spikeWidthPx = 12;
const spikeHeightPx = 9;
const stripeWidthPx = 8;
const chevronHalfWidthPx = 7;
const chevronLiftPx = 5;
const enemyCrownHeightPx = 4;
const enemyEyeOffsetY = 8;

type PlayerFrame = Events["renderPlayer"];

/**
 * Draw the tower interior, altitude markers, solid walls, Normal/Bouncy/Dangerous
 * platforms, patrol enemies, player silhouette, and rising danger edge.
 */
export class GameRenderer {
  private cameraTop = 0;
  private autoScrollActive = false;
  private platforms: readonly Platform[] = [];
  private enemies: readonly Enemy[] = [];
  protected reducedMotion = false;

  /** Subscribe to render snapshots and redraw once renderPlayer arrives. */
  connect(loop: EventLoop<Events>, graphics: Phaser.GameObjects.Graphics) {
    return combineUnsubscribes([
      loop.on("motionPreference", ({ reduced }) => {
        this.reducedMotion = reduced;
      }),
      loop.on("renderCamera", ({ top, autoScrollActive }) => {
        this.cameraTop = top;
        this.autoScrollActive = autoScrollActive;
      }),
      loop.on("renderPlatforms", ({ platforms }) => {
        this.platforms = platforms;
      }),
      loop.on("renderEnemies", ({ enemies }) => {
        this.enemies = enemies;
      }),
      loop.on("renderPlayer", (player) => this.drawFrame(graphics, player)),
    ]);
  }

  /** Render one complete frame in world-to-screen coordinates. */
  private drawFrame(
    graphics: Phaser.GameObjects.Graphics,
    player: PlayerFrame,
  ) {
    const { width, height } = viewport;
    graphics.clear();
    graphics.fillStyle(colors.background).fillRect(0, 0, width, height);
    this.drawAltitudeLines(graphics);
    this.drawPlatforms(graphics);
    this.drawEnemies(graphics);
    this.drawWalls(graphics);
    this.drawPlayer(graphics, player);
    if (this.autoScrollActive) {
      graphics
        .fillStyle(colors.dangerLine)
        .fillRect(0, height - dangerLineHeightPx, width, dangerLineHeightPx);
    }
  }

  /** Draw horizontal block-row grid lines aligned to the scored block baseline. */
  private drawAltitudeLines(graphics: Phaser.GameObjects.Graphics) {
    const topBlock = Math.ceil(
      (startBaselineY - this.cameraTop) / blockHeightPx,
    );
    const bottomBlock = Math.floor(
      (startBaselineY - (this.cameraTop + viewport.height)) / blockHeightPx,
    );
    for (let block = bottomBlock; block <= topBlock; block++) {
      const worldY = startBaselineY - block * blockHeightPx;
      const screenY = Math.round(worldY - this.cameraTop);
      if (screenY < 0 || screenY > viewport.height) continue;
      const isMajor = block % majorBlockInterval === 0;
      graphics.lineStyle(1, isMajor ? colors.majorBlockLine : colors.blockLine);
      graphics.lineBetween(0, screenY, viewport.width, screenY);
    }
  }

  /** Draw all visible platforms with shape-distinct silhouettes per type. */
  private drawPlatforms(graphics: Phaser.GameObjects.Graphics) {
    for (const platform of this.platforms) {
      const screenY = Math.round(platform.y - this.cameraTop);
      if (
        screenY + platform.height < -spikeHeightPx ||
        screenY - spikeHeightPx > viewport.height
      )
        continue;
      if (platform.kind === "bouncy") {
        this.drawBouncyPlatform(graphics, platform, screenY);
      } else if (platform.kind === "dangerous") {
        this.drawDangerousPlatform(graphics, platform, screenY);
      } else {
        graphics
          .fillStyle(colors.platformFill)
          .fillRect(platform.x, screenY, platform.width, platform.height);
        graphics
          .fillStyle(colors.platformCap)
          .fillRect(platform.x, screenY, platform.width, capHeightPx);
      }
    }
  }

  /** Draw a Bouncy pad with spring-coil cap and upward chevron signifier. */
  private drawBouncyPlatform(
    graphics: Phaser.GameObjects.Graphics,
    platform: Platform,
    screenY: number,
  ) {
    graphics
      .fillStyle(colors.bouncyFill)
      .fillRect(platform.x, screenY, platform.width, platform.height);
    graphics
      .fillStyle(colors.bouncyCap)
      .fillRect(platform.x, screenY, platform.width, capHeightPx);
    const midX = platform.x + Math.round(platform.width / 2);
    graphics.lineStyle(2, colors.bouncyCoil);
    graphics.lineBetween(
      midX - chevronHalfWidthPx,
      screenY - 1,
      midX,
      screenY - chevronLiftPx,
    );
    graphics.lineBetween(
      midX,
      screenY - chevronLiftPx,
      midX + chevronHalfWidthPx,
      screenY - 1,
    );
  }

  /** Draw an always-lethal Dangerous platform with hazard stripes and spikes. */
  private drawDangerousPlatform(
    graphics: Phaser.GameObjects.Graphics,
    platform: Platform,
    screenY: number,
  ) {
    graphics
      .fillStyle(colors.dangerousFill)
      .fillRect(platform.x, screenY, platform.width, platform.height);
    graphics.fillStyle(colors.dangerousStripe);
    for (
      let offset = 0;
      offset + stripeWidthPx <= platform.width;
      offset += stripeWidthPx * 2
    ) {
      graphics.fillRect(
        platform.x + offset,
        screenY,
        stripeWidthPx,
        platform.height,
      );
    }
    graphics.fillStyle(colors.spikeTip);
    for (
      let offset = 0;
      offset + spikeWidthPx <= platform.width;
      offset += spikeWidthPx
    ) {
      const left = platform.x + offset;
      graphics.fillTriangle(
        left,
        screenY,
        left + spikeWidthPx / 2,
        screenY - spikeHeightPx,
        left + spikeWidthPx,
        screenY,
      );
    }
  }

  /** Draw patrolling enemies with a flat stompable crown and directional eyes. */
  private drawEnemies(graphics: Phaser.GameObjects.Graphics) {
    for (const enemy of this.enemies) {
      const screenX = Math.round(enemy.x);
      const screenY = Math.round(enemy.y - this.cameraTop);
      if (screenY + enemy.height < 0 || screenY > viewport.height) continue;
      graphics
        .fillStyle(colors.enemyBody)
        .fillRect(screenX, screenY, enemy.width, enemy.height);
      graphics
        .fillStyle(colors.enemyCrown)
        .fillRect(screenX, screenY, enemy.width, enemyCrownHeightPx);
      const shift = Math.sign(enemy.vx) * facingShiftPx;
      graphics
        .fillStyle(colors.enemyEye)
        .fillRect(
          screenX + leftEyeOffsetX + shift,
          screenY + enemyEyeOffsetY,
          eyeSizePx,
          eyeSizePx,
        )
        .fillRect(
          screenX + rightEyeOffsetX + shift,
          screenY + enemyEyeOffsetY,
          eyeSizePx,
          eyeSizePx,
        );
    }
  }

  /** Draw the solid left and right tower boundary rails. */
  private drawWalls(graphics: Phaser.GameObjects.Graphics) {
    const { width, height } = viewport;
    graphics.fillStyle(colors.wall).fillRect(0, 0, wallWidthPx, height);
    graphics
      .fillStyle(colors.wall)
      .fillRect(width - wallWidthPx, 0, wallWidthPx, height);
    graphics.fillStyle(colors.wallEdge).fillRect(wallWidthPx - 1, 0, 1, height);
    graphics
      .fillStyle(colors.wallEdge)
      .fillRect(width - wallWidthPx, 0, 1, height);
  }

  /** Draw the player body and subtle facing eyes. */
  private drawPlayer(
    graphics: Phaser.GameObjects.Graphics,
    player: PlayerFrame,
  ) {
    const screenX = Math.round(player.x);
    const screenY = Math.round(player.y - this.cameraTop);
    const bodyColor = !player.alive
      ? colors.playerDead
      : player.fastFalling
        ? colors.playerFastFall
        : colors.playerBody;
    graphics
      .fillStyle(bodyColor)
      .fillRect(screenX, screenY, player.width, player.height);
    const shift = Math.sign(player.vx) * facingShiftPx;
    graphics
      .fillStyle(colors.playerEye)
      .fillRect(
        screenX + leftEyeOffsetX + shift,
        screenY + eyeOffsetY,
        eyeSizePx,
        eyeSizePx,
      )
      .fillRect(
        screenX + rightEyeOffsetX + shift,
        screenY + eyeOffsetY,
        eyeSizePx,
        eyeSizePx,
      );
  }
}
