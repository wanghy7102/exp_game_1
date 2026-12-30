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
import {
  checkpointFlagHeightPx,
  drawBouncyPlatform,
  drawCheckpointPlatform,
  drawDangerEdge,
  drawDangerousPlatform,
  drawEnemies,
  drawMasonryBackdrop,
  drawNormalPlatform,
  drawPlayer,
  drawWalls,
  palette,
  type PlayerFrame,
} from "./DrawPrimitives";
import { VisualEffects } from "./Effects";

const majorBlockInterval = 5;
const labelPoolSize = 4;

/**
 * Draw the original pixel/geometric tower scene: parallax masonry, brick walls,
 * labeled 5-block altitude markers, shape-distinct platforms, animated patrol
 * enemies, expressive player silhouette, dust particles, and reduced-motion shake.
 */
export class GameRenderer {
  private cameraTop = 0;
  private checkpointBlock = 0;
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
      this.subscribeEffects(loop),
      this.subscribeRender(loop, graphics),
    ]);
    return () => {
      off();
      for (const label of this.labels) label.destroy();
      this.labels = [];
    };
  }

  /** Play dust/spark bursts and shake for a defeated patrol or helmeted enemy. */
  private onEnemyStomped(enemyTop: number, enemyKind?: "patrol" | "helmet") {
    const heavy = enemyKind === "helmet";
    this.effects.shake(heavy ? 5 : 4, heavy ? 9 : 7);
    const color = heavy ? palette.helmetHighlight : palette.enemyCrown;
    this.effects.burst(
      this.lastPlayerCenterX,
      enemyTop,
      color,
      heavy ? 10 : 7,
      heavy ? 130 : 110,
    );
  }

  /** Connect motion preferences and gameplay fact events to VisualEffects. */
  private subscribeEffects(loop: EventLoop<Events>) {
    const fx = this.effects;
    return combineUnsubscribes([
      loop.on("motionPreference", ({ reduced }) =>
        fx.setReducedMotion(reduced),
      ),
      loop.on("restart", ({ startBlock }) => {
        this.checkpointBlock = startBlock ?? 0;
        fx.reset();
      }),
      loop.on("checkpointReached", ({ block, y }) => {
        this.checkpointBlock = block;
        fx.burst(viewport.width / 2, y - 16, palette.checkpointCap, 12, 130);
      }),
      loop.on("advance", () => fx.step(fixedStepSeconds)),
      loop.on("playerMoved", ({ x, width }) => {
        this.lastPlayerCenterX = x + width / 2;
      }),
      loop.on("playerJumped", ({ x, y }) =>
        fx.burst(
          x + playerBounds.width / 2,
          y + playerBounds.height,
          palette.dust,
          4,
          70,
        ),
      ),
      loop.on("playerBounced", ({ platformId, platformTop }) => {
        fx.triggerBounce(platformId);
        fx.burst(this.lastPlayerCenterX, platformTop, palette.bouncyCap, 6, 95);
      }),
      loop.on("enemyStomped", ({ enemyTop, enemyKind }) =>
        this.onEnemyStomped(enemyTop, enemyKind),
      ),
      loop.on("playerDied", () => fx.reset()),
    ]);
  }

  /** Connect render-phase snapshot events and trigger frame drawing. */
  private subscribeRender(
    loop: EventLoop<Events>,
    graphics: Phaser.GameObjects.Graphics,
  ) {
    return combineUnsubscribes([
      loop.on("renderCamera", ({ top }) => {
        this.cameraTop = top;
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
    drawMasonryBackdrop(graphics, this.cameraTop);
    this.drawAltitudeLines(graphics);
    this.drawPlatforms(graphics, shake.x, shake.y);
    drawEnemies(graphics, this.enemies, this.cameraTop, shake.x, shake.y);
    drawPlayer(graphics, player, this.cameraTop, shake.x, shake.y);
    this.drawParticles(graphics, shake.x, shake.y);
    drawWalls(graphics, this.cameraTop);
    if (this.cameraTop < 0) drawDangerEdge(graphics);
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
      if (this.drawBlockLine(graphics, block, labelIndex)) labelIndex++;
    }
    for (let i = labelIndex; i < this.labels.length; i++) {
      this.labels[i]?.setVisible(false);
    }
  }

  /** Draw a single altitude grid line and return true if a major label was placed. */
  private drawBlockLine(
    graphics: Phaser.GameObjects.Graphics,
    block: number,
    labelIndex: number,
  ): boolean {
    const screenY = Math.round(
      startBaselineY - block * blockHeightPx - this.cameraTop,
    );
    if (screenY < 0 || screenY > viewport.height) return false;
    const isMajor = block > 0 && block % majorBlockInterval === 0;
    const color = isMajor ? palette.majorBlockLine : palette.blockLine;
    graphics
      .lineStyle(1, color)
      .lineBetween(0, screenY, viewport.width, screenY);
    const label = this.labels[labelIndex];
    if (!isMajor || screenY < 14 || !label) return false;
    label
      .setText(`${block}`)
      .setPosition(wallWidthPx + 6, screenY - 14)
      .setVisible(true);
    return true;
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
        screenY + platform.height < -(checkpointFlagHeightPx + 2) ||
        screenY - (checkpointFlagHeightPx + 2) > viewport.height
      )
        continue;
      const x = platform.x + sx;
      if (platform.kind === "checkpoint") {
        const block = Math.round((startBaselineY - platform.y) / blockHeightPx);
        drawCheckpointPlatform(
          graphics,
          platform,
          x,
          screenY,
          block <= this.checkpointBlock,
        );
      } else if (platform.kind === "bouncy")
        drawBouncyPlatform(
          graphics,
          platform,
          x,
          screenY,
          this.effects.bounceFlash(platform.id) > 0,
        );
      else if (platform.kind === "dangerous")
        drawDangerousPlatform(graphics, platform, x, screenY);
      else drawNormalPlatform(graphics, platform, x, screenY);
    }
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
}
