import type Phaser from "phaser";
import {
  blockHeightPx,
  startBaselineY,
  viewport,
  wallWidthPx,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, Platform } from "../events/types";

const colors = {
  background: 0x101d32,
  blockLine: 0x1c304f,
  majorBlockLine: 0x2d4a75,
  wall: 0x263f63,
  wallEdge: 0x4c719e,
  platformFill: 0x9fb8d1,
  platformCap: 0xd7e6f5,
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

type PlayerFrame = Events["renderPlayer"];

/**
 * Draw the tower interior, altitude markers, solid walls, Normal platforms,
 * player silhouette, and rising danger edge from EventLoop render snapshots.
 */
export class GameRenderer {
  private cameraTop = 0;
  private autoScrollActive = false;
  private platforms: readonly Platform[] = [];

  /** Subscribe to render snapshots and redraw once renderPlayer arrives. */
  connect(loop: EventLoop<Events>, graphics: Phaser.GameObjects.Graphics) {
    return combineUnsubscribes([
      loop.on("renderCamera", ({ top, autoScrollActive }) => {
        this.cameraTop = top;
        this.autoScrollActive = autoScrollActive;
      }),
      loop.on("renderPlatforms", ({ platforms }) => {
        this.platforms = platforms;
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

  /** Draw visible Normal platforms with a bright top cap bevel. */
  private drawPlatforms(graphics: Phaser.GameObjects.Graphics) {
    for (const platform of this.platforms) {
      const screenY = Math.round(platform.y - this.cameraTop);
      if (screenY + platform.height < 0 || screenY > viewport.height) continue;
      graphics
        .fillStyle(colors.platformFill)
        .fillRect(platform.x, screenY, platform.width, platform.height);
      graphics
        .fillStyle(colors.platformCap)
        .fillRect(platform.x, screenY, platform.width, capHeightPx);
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
