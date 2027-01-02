import type Phaser from "phaser";
import {
  enemyBounds,
  extraLifeBounds,
  fixedStepSeconds,
  playerBounds,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type {
  Enemy,
  EnemyKind,
  Events,
  ExtraLifePickup,
  Platform,
} from "../events/types";
import { drawBackdrop } from "./DrawBackdrop";
import { syncEnemiesWithDrops } from "./DrawBoss";
import { drawPlatformChains } from "./DrawChains";
import {
  drawBouncyPlatform,
  drawDangerEdge,
  drawDangerousPlatform,
  drawEnemies,
  drawNormalPlatform,
  drawPlayer,
  drawWalls,
  palette,
  type PlayerFrame,
} from "./DrawPrimitives";
import { drawExtraLifePickups } from "./DrawStar";
import { VisualEffects } from "./Effects";

/**
 * Draw the original pixel/geometric tower scene: parallax masonry, brick walls,
 * shape-distinct platforms, animated patrol enemies, expressive player silhouette,
 * dust particles, and reduced-motion shake.
 */
export class GameRenderer {
  private cameraTop = 0;
  private platforms: readonly Platform[] = [];
  private enemies: readonly Enemy[] = [];
  private pickups: readonly ExtraLifePickup[] = [];
  private reducedMotion = false;
  private animTicks = 0;
  private readonly effects = new VisualEffects();
  private lastPlayerCenterX = viewport.width / 2;

  /** Subscribe to simulation render & fact events; returns listener teardown. */
  connect(loop: EventLoop<Events>, graphics: Phaser.GameObjects.Graphics) {
    return combineUnsubscribes([
      this.subscribeEffects(loop),
      this.subscribeRender(loop, graphics),
    ]);
  }

  /** Play dust/spark bursts and shake for a defeated or hit enemy. */
  private onEnemyStomped(enemyTop: number, enemyKind?: EnemyKind) {
    const heavy = enemyKind !== undefined && enemyKind !== "patrol";
    this.effects.shake(heavy ? 5 : 4, heavy ? 9 : 7);
    this.effects.burst(
      this.lastPlayerCenterX,
      enemyTop,
      palette.enemyCrown,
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

  /** Play a large 360° dual-ring starburst centered at (cx, cy). */
  private starBurst(cx: number, cy: number, save: boolean) {
    const colors = [
      palette.totemGold,
      palette.totemHighlight,
      palette.totemGem,
    ];
    if (save) this.effects.shake(5, 10);
    this.effects.radialBurst(
      cx,
      cy,
      colors,
      save ? 20 : 24,
      save ? 190 : 210,
      save ? 6 : 7,
    );
  }

  /** Connect motion, restart, star, boss-clear, and drop-in effect listeners. */
  private subscribeEffects(loop: EventLoop<Events>) {
    const fx = this.effects;
    const sHalfW = extraLifeBounds.width / 2;
    const sHalfH = extraLifeBounds.height / 2;
    return combineUnsubscribes([
      loop.on("motionPreference", ({ reduced }) => {
        this.reducedMotion = reduced;
        fx.setReducedMotion(reduced);
      }),
      loop.on("restart", () => {
        this.animTicks = 0;
        fx.reset();
      }),
      loop.on("extraLifeCollected", ({ x, y }) =>
        this.starBurst(x + sHalfW, y + sHalfH, false),
      ),
      loop.on("playerRescued", ({ x, y }) =>
        this.starBurst(
          x + playerBounds.width / 2,
          y + playerBounds.height / 2,
          true,
        ),
      ),
      loop.on("bossDefeated", ({ y }) =>
        this.starBurst(
          viewport.width / 2,
          y - extraLifeBounds.hoverOffsetPx - sHalfH,
          true,
        ),
      ),
      loop.on("platformsDropped", ({ platformIds, platformLayers }) =>
        fx.triggerPlatformDrop(platformIds, platformLayers),
      ),
      this.subscribeActionEffects(loop),
    ]);
  }

  /** Connect per-tick motion, jump, bounce, stomp, and death effect listeners. */
  private subscribeActionEffects(loop: EventLoop<Events>) {
    const fx = this.effects;
    return combineUnsubscribes([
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
      loop.on("enemyStomped", ({ enemyTop, enemyKind, fromBelow }) =>
        this.onEnemyStomped(
          fromBelow ? enemyTop + enemyBounds.height : enemyTop,
          enemyKind,
        ),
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

  /** Render one complete frame in world-to-screen coordinates. */
  private drawFrame(
    graphics: Phaser.GameObjects.Graphics,
    player: PlayerFrame,
  ) {
    this.lastPlayerCenterX = player.x + player.width / 2;
    const shake = this.effects.getShakeOffset();
    graphics.clear();
    drawBackdrop(graphics, this.cameraTop, this.animTicks, this.reducedMotion);
    this.drawChains(graphics, shake.x, shake.y);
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
    this.drawActors(graphics, player, shake.x, shake.y);
    this.drawParticles(graphics, shake.x, shake.y);
    drawWalls(graphics, this.cameraTop);
    if (this.cameraTop < 0) drawDangerEdge(graphics);
  }

  /** Draw enemies synced to platform drops and the player silhouette. */
  private drawActors(
    graphics: Phaser.GameObjects.Graphics,
    player: PlayerFrame,
    sx: number,
    sy: number,
  ) {
    const synced = syncEnemiesWithDrops(this.enemies, this.platforms, (id) =>
      Math.round(this.effects.platformDropOffset(id)),
    );
    drawEnemies(graphics, synced, this.cameraTop, sx, sy, this.reducedMotion);
    drawPlayer(graphics, player, this.cameraTop, sx, sy, this.reducedMotion);
  }

  /** Draw subtle background-toned chains behind both sides of every platform. */
  private drawChains(
    graphics: Phaser.GameObjects.Graphics,
    sx: number,
    sy: number,
  ) {
    for (const platform of this.platforms) {
      const dropY = Math.round(this.effects.platformDropOffset(platform.id));
      const press =
        platform.kind === "bouncy" && this.effects.bounceFlash(platform.id) > 0
          ? 3
          : 0;
      const anchorY =
        Math.round(platform.y - this.cameraTop) + dropY + sy + press;
      drawPlatformChains(graphics, platform, platform.x + sx, anchorY);
    }
  }

  /** Draw all visible platforms with shape-distinct pixel silhouettes. */
  private drawPlatforms(
    graphics: Phaser.GameObjects.Graphics,
    sx: number,
    sy: number,
  ) {
    for (const platform of this.platforms) {
      const dropY = Math.round(this.effects.platformDropOffset(platform.id));
      const screenY = Math.round(platform.y - this.cameraTop) + dropY + sy;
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
