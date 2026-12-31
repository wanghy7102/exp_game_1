import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  cameraConfig,
  platformDefaults,
  playerBounds,
  rescueInvulnerabilityTicks,
  startBaselineY,
  viewport,
} from "../../src/config";
import { ScoreTracker } from "../../src/entities/ScoreTracker";
import { EventLoop } from "../../src/events/EventLoop";
import type { Events, InputSnapshot, Platform } from "../../src/events/types";
import { PlatformField } from "../../src/entities/PlatformField";
import { connectClimberWorld } from "../../src/game/ClimberWorld";
import { CollisionResolver } from "../../src/game/CollisionResolver";

const idle: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  fastFall: false,
};

/** Build a connected headless climber world driven solely by InputSnapshot. */
function createWorld(seed = 123) {
  const loop = new EventLoop<Events>();
  let nextInput: InputSnapshot = idle;
  let score = 0;
  let died = false;
  let player: Events["renderPlayer"] | undefined;
  let camera: Events["renderCamera"] | undefined;
  let platforms: readonly Platform[] = [];

  connectClimberWorld(loop);
  loop.on("input", () => loop.emit({ type: "inputState", ...nextInput }));
  loop.on("scoreUpdated", (e) => {
    score = e.score;
  });
  loop.on("playerDied", () => {
    died = true;
  });
  loop.on("renderPlayer", (e) => {
    player = e;
  });
  loop.on("renderCamera", (e) => {
    camera = e;
  });
  loop.on("renderPlatforms", (e) => {
    platforms = e.platforms;
  });

  const restart = (nextSeed = seed) => {
    score = 0;
    died = false;
    nextInput = idle;
    loop.emit({ type: "restart", seed: nextSeed });
    loop.emitPhases({ type: "render" });
  };
  const tick = (input: Partial<InputSnapshot> = {}) => {
    nextInput = { ...idle, ...input };
    loop.emit({ type: "advance" });
    loop.emitPhases({ type: "render" });
  };

  restart(seed);
  return {
    tick,
    restart,
    getScore: () => score,
    isDied: () => died,
    getPlayer: () => {
      if (!player) throw new Error("Missing player snapshot");
      return player;
    },
    getCamera: () => {
      if (!camera) throw new Error("Missing camera snapshot");
      return camera;
    },
    getPlatforms: () => platforms,
  };
}

describe("Climber core loop", () => {
  it("keeps camera anchored without auto-scroll and only follows peak climbs upward", () => {
    const world = createWorld();
    for (let i = 0; i < 60; i++) world.tick();
    expect(world.getCamera().top).toBe(0);
    expect(world.isDied()).toBe(false);

    // Jumping once stays below followTopRatio (42% of 640 = 268.8), so camera must NOT move.
    for (let i = 0; i < 120; i++) {
      world.tick({ jumpHeld: i < 20, jumpPressed: i === 0 });
    }
    expect(world.getCamera().top).toBe(0);
    expect(world.isDied()).toBe(false);
  });

  it("scores +1 per block monotonically and never decreases on descent", () => {
    const world = createWorld();
    expect(world.getScore()).toBe(0);

    let maxScore = 0;
    for (let i = 0; i < 30; i++) {
      world.tick({ jumpHeld: true, jumpPressed: i === 0 });
      expect(world.getScore()).toBeGreaterThanOrEqual(maxScore);
      maxScore = world.getScore();
    }
    expect(maxScore).toBeGreaterThanOrEqual(1);

    const peakScore = world.getScore();
    for (let i = 0; i < 20; i++) world.tick();
    expect(world.getScore()).toBe(peakScore);
  });

  it("passes upward through one-way platforms and lands cleanly from above", () => {
    const world = createWorld();
    const firstTier = world.getPlatforms()[1];
    if (!firstTier) throw new Error("Expected first generated tier");
    expect(firstTier.y).toBe(startBaselineY - blockHeightPx);

    let sawAbove = false;
    let landedOnTier = false;
    for (let i = 0; i < 80; i++) {
      const p = world.getPlayer();
      const targetX =
        firstTier.x + firstTier.width / 2 - playerBounds.width / 2;
      world.tick({
        left: p.x > targetX + 4,
        right: p.x < targetX - 4,
        jumpHeld: true,
        jumpPressed: i === 0,
      });
      const after = world.getPlayer();
      if (after.y + after.height < firstTier.y) sawAbove = true;
      if (after.grounded && after.y + after.height === firstTier.y) {
        landedOnTier = true;
        break;
      }
    }
    expect(sawAbove).toBe(true);
    expect(landedOnTier).toBe(true);
  });

  it("resolves landing before bottom-edge fall-off when landing right on cameraBottom", () => {
    const loop = new EventLoop<Events>();
    new CollisionResolver().connect(loop);
    const emitted: string[] = [];
    loop.on("playerLanded", () => emitted.push("landed"));
    loop.on("playerDied", () => emitted.push("died"));
    loop.emit({ type: "restart", seed: 1 });
    loop.emit({
      type: "cameraUpdated",
      top: 0,
      bottom: viewport.height,
    });
    loop.emit({
      type: "platformsSnapshot",
      platforms: [
        {
          id: 99,
          x: 0,
          y: viewport.height,
          width: viewport.width,
          height: platformDefaults.height,
          kind: "normal",
        },
      ],
    });
    loop.emit({
      type: "playerMoved",
      x: 100,
      y: viewport.height - playerBounds.height + 4,
      prevY: viewport.height - playerBounds.height - 2,
      vx: 0,
      vy: 200,
      width: playerBounds.width,
      height: playerBounds.height,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
      invulnerable: false,
      extraLives: 0,
    });
    loop.emit({ type: "collide" });
    loop.emit({ type: "resolve" });
    expect(emitted).toEqual(["landed"]);
  });

  it("resets score, camera, player, and alive status on restart", () => {
    const world = createWorld(55);
    for (let i = 0; i < 30; i++) {
      world.tick({ jumpHeld: true, jumpPressed: i === 0 });
    }
    expect(world.getScore()).toBeGreaterThanOrEqual(1);
    world.restart(55);
    expect(world.getScore()).toBe(0);
    expect(world.isDied()).toBe(false);
    expect(world.getCamera().top).toBe(0);
    expect(world.getPlayer().y).toBe(startBaselineY - playerBounds.height);
  });

  it("culls platforms far below the elevated camera", () => {
    const loop = new EventLoop<Events>();
    new PlatformField().connect(loop);
    let snapshot: readonly Platform[] = [];
    loop.on("platformsSnapshot", ({ platforms }) => {
      snapshot = platforms;
    });
    loop.emit({
      type: "platformsReset",
      platforms: [
        {
          id: 1,
          x: 0,
          y: startBaselineY,
          width: viewport.width,
          height: platformDefaults.height,
          kind: "normal",
        },
        {
          id: 2,
          x: 0,
          y: -500,
          width: 96,
          height: platformDefaults.height,
          kind: "normal",
        },
      ],
    });
    const cameraTop = -1000;
    loop.emit({
      type: "cameraUpdated",
      top: cameraTop,
      bottom: cameraTop + viewport.height,
    });
    loop.emit({ type: "spawn" });
    const cullCutoff = cameraTop + viewport.height + cameraConfig.cullBelowPx;
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]?.y).toBeLessThanOrEqual(cullCutoff);
  });

  it("ignores score increments after playerDied and avoids double-counting revisited blocks", () => {
    const loop = new EventLoop<Events>();
    new ScoreTracker().connect(loop);
    let score = 0;
    loop.on("scoreUpdated", (e) => {
      score = e.score;
    });
    loop.emit({ type: "restart", seed: 1 });
    expect(score).toBe(0);

    // Climb to block 1, descend below, and revisit block 1 -> score stays 1.
    loop.emit({
      type: "playerSettled",
      x: 0,
      y: startBaselineY - blockHeightPx - playerBounds.height,
      height: playerBounds.height,
      vy: 0,
      grounded: true,
      alive: true,
    });
    loop.emit({ type: "score" });
    expect(score).toBe(1);

    loop.emit({
      type: "playerSettled",
      x: 0,
      y: startBaselineY - playerBounds.height,
      height: playerBounds.height,
      vy: 0,
      grounded: true,
      alive: true,
    });
    loop.emit({ type: "score" });
    expect(score).toBe(1);

    loop.emit({
      type: "playerSettled",
      x: 0,
      y: startBaselineY - blockHeightPx - playerBounds.height,
      height: playerBounds.height,
      vy: 0,
      grounded: true,
      alive: true,
    });
    loop.emit({ type: "score" });
    expect(score).toBe(1);

    // Dying before entering block 2 freezes score at 1.
    loop.emit({ type: "playerDied", reason: "fall" });
    loop.emit({
      type: "playerSettled",
      x: 0,
      y: startBaselineY - blockHeightPx * 3 - playerBounds.height,
      height: playerBounds.height,
      vy: 0,
      grounded: true,
      alive: false,
    });
    loop.emit({ type: "score" });
    expect(score).toBe(1);
  });

  it("collects Extra-Life Totems, rescues onto the nearest safe ledge below with invulnerability, and preserves score", () => {
    const loop = new EventLoop<Events>();
    connectClimberWorld(loop);
    let score = 0;
    let lives = 0;
    let died = false;
    const rescues: Events["playerRescued"][] = [];
    let player: Events["renderPlayer"] | undefined;
    loop.on("scoreUpdated", (e) => {
      score = e.score;
    });
    loop.on("livesUpdated", (e) => {
      lives = e.lives;
    });
    loop.on("playerRescued", (e) => rescues.push(e));
    loop.on("playerDied", () => {
      died = true;
    });
    loop.on("renderPlayer", (e) => {
      player = e;
    });
    loop.on("input", () =>
      loop.emit({
        type: "inputState",
        left: false,
        right: false,
        jumpHeld: true,
        jumpPressed: true,
        fastFall: false,
      }),
    );

    loop.emit({ type: "restart", seed: 1, fixture: "extraLife" });
    expect(lives).toBe(0);
    // Jump through the floating pickup and into the spike right above it.
    for (let i = 0; i < 30 && rescues.length === 0; i++) {
      loop.emit({ type: "advance" });
    }
    loop.emitPhases({ type: "render" });
    expect(died).toBe(false);
    expect(rescues).toHaveLength(1);
    expect(rescues[0]?.reason).toBe("spike");
    expect(lives).toBe(0);
    expect(player?.y).toBe(
      startBaselineY - blockHeightPx - playerBounds.height,
    );
    expect(player?.invulnerableTicks).toBe(rescueInvulnerabilityTicks);
    expect(score).toBeGreaterThanOrEqual(1);
  });
});
