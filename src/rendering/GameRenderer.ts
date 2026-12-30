import type Phaser from "phaser";
import {
  blockHeightPx,
  fixedStepSeconds,
  playerBounds,
  startBaselineY,
  viewport,
  wallWidthPx,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, Platform } from "../events/types";
import { VisualEffects } from "./Effects";

const palette = {
  background: 0x0e192b,
  masonry: 0x132238,
  blockLine: 0x1b2e4b,
  majorBlockLine: 0x2f4f7d,
  wallBase: 0x243b5e,
  wallMortar: 0x16263f,
  wallEdge: 0x5c85b8,
  platformFill: 0x8ea9c4,
  platformShadow: 0x4f6885,
  platformCap: 0xdbe9f7,
  bouncyFill: 0x1f6b4b,
  bouncyCap: 0x62f5a9,
  bouncyCoil: 0xd8ffe8,
  dangerousFill: 0x631f28,
  dangerousStripe: 0xff6b6b,
  spikeBase: 0xd4dbe3,
  spikeTip: 0xffe4e4,
  enemyBody: 0xe67e36,
  enemyShadow: 0xa14d1c,
  enemyCrown: 0xffd166,
  enemyEye: 0x140d09,
  playerBody: 0x72ebd9,
  playerShade: 0x3ba89a,
  playerTuft: 0xb7fff4,
  playerDead: 0x7e8f9e,
  playerEye: 0x081321,
  dangerBand: 0x4d1720,
  dangerLine: 0xff6b6b,
  dust: 0xb7cde4,
} as const;

const majorBlockInterval = 5;
const spikeWidthPx = 12;
const spikeHeightPx = 9;
const masonrySpacingY = 96;
const brickHeightPx = 20;
const labelPoolSize = 4;

type PlayerFrame = Events["renderPlayer"];

/**
 * Draw the original pixel/geometric tower scene: parallax masonry, brick walls,
 * labeled 5-block altitude markers, shape-distinct platforms, animated patrol
 * enemies, expressive player silhouette, dust particles, and reduced-motion shake.
 */
export class GameRenderer {
  private cameraTop = 0;
  private autoScrollActive = false;
  private platforms: readonly Platform[] = [];
  private enemies: readonly Enemy[] = [];
  private readonly effects = new VisualEffects();
  private labels: Phaser.GameObjects.Text[] = [];
  private lastPlayerCenterX = viewport.width / 2;

  /** Subscribe to simulation render & fact events; dispose all objects on teardown. */
  connect(
    loop: EventLoop<Events>,
    graphics: Phaser.GameObjects.Graphics,
    scene?: Phaser.Scene,
  ) {
    this.labels = scene ? this.createLabelPool(scene) : [];
    const off = combineUnsubscribes([
      loop.on("motionPreference", ({ reduced }) => {
        this.effects.setReducedMotion(reduced);
      }),
      loop.on("restart", () => this.effects.reset()),
      loop.on("advance", () => this.effects.step(fixedStepSeconds)),
      loop.on("playerMoved", ({ x, width }) => {
        this.lastPlayerCenterX = x + width / 2;
      }),
      loop.on("playerJumped", ({ x, y }) =>
        this.effects.burst(
          x + playerBounds.width / 2,
          y + playerBounds.height,
          palette.dust,
          4,
          70,
        ),
      ),
      loop.on("playerBounced", ({ platformId, platformTop }) => {
        this.effects.triggerBounce(platformId);
        this.effects.burst(
          this.lastPlayerCenterX,
          platformTop,
          palette.bouncyCap,
          6,
          95,
        );
      }),
      loop.on("enemyStomped", ({ enemyTop }) => {
        this.effects.shake(4, 7);
        this.effects.burst(
          this.lastPlayerCenterX,
          enemyTop,
          palette.enemyCrown,
          7,
          110,
        );
      }),
      loop.on("playerDied", () => this.effects.reset()),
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
    return () => {
      off();
      for (const label of this.labels) label.destroy();
      this.labels = [];
    };
  }

  /** Create a small reusable pool of world-space altitude marker labels. */
  private createLabelPool(scene: Phaser.Scene): Phaser.GameObjects.Text[] {
    const pool: Phaser.GameObjects.Text[] = [];
    for (let i = 0; i < labelPoolSize; i++) {
      const text = scene.add.text(wallWidthPx + 6, 0, "", {
        fontFamily: "monospace",
        fontSize: "11px",
        color: "#6e93bd",
      });
      text.setVisible(false);
      pool.push(text);
    }
    return pool;
  }

  /** Render one complete frame in world-to-screen coordinates. */
  private drawFrame(
    graphics: Phaser.GameObjects.Graphics,
    player: PlayerFrame,
  ) {
    this.lastPlayerCenterX = player.x + player.width / 2;
    const shake = this.effects.getShakeOffset();
    const { width, height } = viewport;
    graphics.clear();
    graphics.fillStyle(palette.background).fillRect(0, 0, width, height);
    this.drawMasonryBackdrop(graphics);
    this.drawAltitudeLines(graphics);
    this.drawPlatforms(graphics, shake.x, shake.y);
    this.drawEnemies(graphics, shake.x, shake.y);
    this.drawPlayer(graphics, player, shake.x, shake.y);
    this.drawParticles(graphics, shake.x, shake.y);
    this.drawWalls(graphics);
    if (this.autoScrollActive) this.drawDangerEdge(graphics);
  }

  /** Draw subtle parallax masonry rectangles for vertical motion readability. */
  private drawMasonryBackdrop(graphics: Phaser.GameObjects.Graphics) {
    const parallaxOffset = Math.round(
      (-this.cameraTop * 0.35) % masonrySpacingY,
    );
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

  /** Draw horizontal block-row grid lines and update 5-block altitude labels. */
  private drawAltitudeLines(graphics: Phaser.GameObjects.Graphics) {
    const topBlock = Math.ceil(
      (startBaselineY - this.cameraTop) / blockHeightPx,
    );
    const bottomBlock = Math.floor(
      (startBaselineY - (this.cameraTop + viewport.height)) / blockHeightPx,
    );
    let labelIndex = 0;
    for (let block = bottomBlock; block <= topBlock; block++) {
      const worldY = startBaselineY - block * blockHeightPx;
      const screenY = Math.round(worldY - this.cameraTop);
      if (screenY < 0 || screenY > viewport.height) continue;
      const isMajor = block > 0 && block % majorBlockInterval === 0;
      graphics.lineStyle(
        1,
        isMajor ? palette.majorBlockLine : palette.blockLine,
      );
      graphics.lineBetween(0, screenY, viewport.width, screenY);
      if (isMajor && screenY >= 14 && labelIndex < this.labels.length) {
        const label = this.labels[labelIndex++];
        label
          ?.setText(`${block}`)
          .setPosition(wallWidthPx + 6, screenY - 14)
          .setVisible(true);
      }
    }
    for (let i = labelIndex; i < this.labels.length; i++) {
      this.labels[i]?.setVisible(false);
    }
  }

  /** Draw all visible platforms with shape-distinct pixel silhouettes. */
  private drawPlatforms(
    graphics: Phaser.GameObjects.Graphics,
    sx: number,
    sy: number,
  ) {
    for (const platform of this.platforms) {
      const screenY = Math.round(platform.y - this.cameraTop) + sy;
      if (
        screenY + platform.height < -spikeHeightPx ||
        screenY - spikeHeightPx > viewport.height
      )
        continue;
      const x = platform.x + sx;
      if (platform.kind === "bouncy")
        this.drawBouncy(graphics, platform, x, screenY);
      else if (platform.kind === "dangerous")
        this.drawDangerous(graphics, platform, x, screenY);
      else this.drawNormal(graphics, platform, x, screenY);
    }
  }

  /** Draw a beveled Normal stone ledge with subtle brick joint seams. */
  private drawNormal(
    g: Phaser.GameObjects.Graphics,
    p: Platform,
    x: number,
    y: number,
  ) {
    g.fillStyle(palette.platformShadow).fillRect(
      x,
      y + 4,
      p.width,
      p.height - 4,
    );
    g.fillStyle(palette.platformFill).fillRect(x, y, p.width, p.height - 3);
    g.fillStyle(palette.platformCap).fillRect(x, y, p.width, 4);
    g.lineStyle(1, palette.platformShadow);
    for (let offset = 24; offset < p.width; offset += 24) {
      g.lineBetween(x + offset, y + 4, x + offset, y + p.height);
    }
  }

  /** Draw a Bouncy pad with spring coils, bright cap, and rebound compression. */
  private drawBouncy(
    g: Phaser.GameObjects.Graphics,
    p: Platform,
    x: number,
    y: number,
  ) {
    const press = this.effects.bounceFlash(p.id) > 0 ? 3 : 0;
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
  private drawDangerous(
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

  /** Draw patrolling enemies with stompable crown, directional eyes, and animated feet. */
  private drawEnemies(g: Phaser.GameObjects.Graphics, sx: number, sy: number) {
    for (const enemy of this.enemies) {
      const x = Math.round(enemy.x) + sx;
      const y = Math.round(enemy.y - this.cameraTop) + sy;
      if (y + enemy.height < 0 || y > viewport.height) continue;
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
  }

  /** Draw the player character with visor eyes, shade, and fast-fall trail. */
  private drawPlayer(
    g: Phaser.GameObjects.Graphics,
    player: PlayerFrame,
    sx: number,
    sy: number,
  ) {
    const x = Math.round(player.x) + sx;
    const y = Math.round(player.y - this.cameraTop) + sy;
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
      g.fillStyle(palette.playerTuft).fillRect(
        x + 3,
        y + 2,
        player.width - 6,
        3,
      );
    }
    const shift = Math.sign(player.vx) * 2;
    g.fillStyle(palette.playerEye)
      .fillRect(x + 6 + shift, y + 10, 4, 5)
      .fillRect(x + 18 + shift, y + 10, 4, 5);
  }

  /** Draw transient dust/spark particles when reducedMotion is inactive. */
  private drawParticles(
    g: Phaser.GameObjects.Graphics,
    sx: number,
    sy: number,
  ) {
    for (const p of this.effects.getParticles()) {
      const py = Math.round(p.y - this.cameraTop) + sy;
      g.fillStyle(p.color).fillRect(Math.round(p.x) + sx, py, p.size, p.size);
    }
  }

  /** Draw textured solid brick rails along the exact left/right physics walls. */
  private drawWalls(g: Phaser.GameObjects.Graphics) {
    const { width, height } = viewport;
    g.fillStyle(palette.wallBase)
      .fillRect(0, 0, wallWidthPx, height)
      .fillRect(width - wallWidthPx, 0, wallWidthPx, height);
    g.fillStyle(palette.wallMortar);
    const offset = Math.round(-this.cameraTop) % brickHeightPx;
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

  /** Draw the rising bottom danger band reinforcing the auto-scroll loss edge. */
  private drawDangerEdge(g: Phaser.GameObjects.Graphics) {
    const { width, height } = viewport;
    g.fillStyle(palette.dangerBand).fillRect(0, height - 8, width, 8);
    g.fillStyle(palette.dangerLine).fillRect(0, height - 4, width, 4);
  }
}
