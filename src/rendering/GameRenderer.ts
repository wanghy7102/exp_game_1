import type Phaser from "phaser";
import {
  blockHeightPx,
  extraLifeBounds,
  fixedStepSeconds,
  playerBounds,
  startBaselineY,
  viewport,
  wallWidthPx,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Enemy, Events, ExtraLifePickup, Platform } from "../events/types";
import {
  drawBouncyPlatform,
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
import { drawExtraLifePickups } from "./DrawStar";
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
  private platforms: readonly Platform[] = [];
  private enemies: readonly Enemy[] = [];
  private pickups: readonly ExtraLifePickup[] = [];
  private reducedMotion = false;
  private animTicks = 0;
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

  /** Play jump dust particles under the player's feet. */
  private onPlayerJumped(x: number, y: number) {
    this.effects.burst(
      x + playerBounds.width / 2,
      y + playerBounds.height,
      palette.dust,
      4,
      70,
    );
  }

  /** Play spring flash and burst on Bouncy pad launch. */
  private onPlayerBounced(id: number, top: number) {
    this.effects.triggerBounce(id);
    this.effects.burst(this.lastPlayerCenterX, top, palette.bouncyCap, 6, 95);
  }

  /** Play a large 360° dual-ring starburst for star collection or rescue. */
  private starBurst(x: number, y: number, save: boolean) {
    const { width, height } = save ? playerBounds : extraLifeBounds;
    const colors = [
      palette.totemGold,
      palette.totemHighlight,
      palette.totemGem,
    ];
    if (save) this.effects.shake(5, 10);
    this.effects.radialBurst(
      x + width / 2,
      y + height / 2,
      colors,
      save ? 20 : 24,
      save ? 190 : 210,
      save ? 6 : 7,
    );
  }

  /** Connect motion preferences and gameplay fact events to VisualEffects. */
  private subscribeEffects(loop: EventLoop<Events>) {
    const fx = this.effects;
    return combineUnsubscribes([
      loop.on("motionPreference", ({ reduced }) => {
        this.reducedMotion = reduced;
        fx.setReducedMotion(reduced);
      }),
      loop.on("restart", () => {
        this.animTicks = 0;
        fx.reset();
      }),
      loop.on("extraLifeCollected", ({ x, y }) => this.starBurst(x, y, false)),
      loop.on("playerRescued", ({ x, y }) => this.starBurst(x, y, true)),
      loop.on("advance", () => {
        this.animTicks++;
        fx.step(fixedStepSeconds);
      }),
      loop.on("playerMoved", ({ x, width }) => {
        this.lastPlayerCenterX = x + width / 2;
      }),
      loop.on("playerJumped", ({ x, y }) => this.onPlayerJumped(x, y)),
      loop.on("playerBounced", ({ platformId, platformTop }) =>
        this.onPlayerBounced(platformId, platformTop),
      ),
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
      loop.on("renderPickups", ({ pickups }) => {
        this.pickups = pickups;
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
    const starTicks = this.reducedMotion ? 0 : this.animTicks;
    drawExtraLifePickups(
      graphics,
      this.pickups,
      this.cameraTop,
      shake.x,
      shake.y,
      starTicks,
    );
    drawEnemies(graphics, this.enemies, this.cameraTop, shake.x, shake.y);
    drawPlayer(
      graphics,
      player,
      this.cameraTop,
      shake.x,
      shake.y,
      this.reducedMotion,
    );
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
      if (screenY + platform.height < -12 || screenY - 12 > viewport.height)
        continue;
      const x = platform.x + sx;
      if (platform.kind === "bouncy")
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
