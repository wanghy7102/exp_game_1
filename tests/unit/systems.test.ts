import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  enemyBounds,
  platformDefaults,
  playerBounds,
  startBaselineY,
  viewport,
} from "../../src/config";
import { CameraState } from "../../src/entities/CameraState";
import { EnemyManager } from "../../src/entities/EnemyManager";
import { EventLoop } from "../../src/events/EventLoop";
import type { Enemy, Events, Platform } from "../../src/events/types";
import { connectClimberWorld } from "../../src/game/ClimberWorld";
import { CollisionResolver } from "../../src/game/CollisionResolver";

/** Build a bare CollisionResolver harness for tie-breaking unit tests. */
function createCollisionHarness() {
  const loop = new EventLoop<Events>();
  new CollisionResolver().connect(loop);
  const outcomes: string[] = [];
  loop.on("playerDied", ({ reason }) => outcomes.push(`died:${reason}`));
  loop.on("enemyStomped", ({ enemyId }) => outcomes.push(`stomp:${enemyId}`));
  loop.on("playerBounced", ({ platformId }) =>
    outcomes.push(`bounce:${platformId}`),
  );
  loop.on("playerLanded", ({ platformId }) =>
    outcomes.push(`land:${platformId}`),
  );
  loop.emit({ type: "restart", seed: 1 });
  loop.emit({
    type: "cameraUpdated",
    top: 0,
    bottom: viewport.height,
  });
  return {
    loop,
    outcomes,
    resolve(
      player: Events["playerMoved"],
      platforms: readonly Platform[],
      enemies: readonly Enemy[],
    ) {
      loop.emit({ type: "platformsSnapshot", platforms });
      loop.emit({ type: "enemiesSnapshot", enemies });
      loop.emit(player);
      loop.emit({ type: "collide" });
      loop.emit({ type: "resolve" });
    },
  };
}

const baseEnemy: Enemy = {
  id: 1,
  x: 100,
  y: 300,
  width: enemyBounds.width,
  height: enemyBounds.height,
  vx: enemyBounds.speedPxPerSec,
  minX: 80,
  maxX: 176,
  kind: "patrol",
};

const helmetEnemy: Enemy = {
  ...baseEnemy,
  id: 2,
  kind: "helmet",
};

describe("M2 systems", () => {
  it("resolves stomp from above, fatal side hit, and spike priority over stomp", () => {
    const stompH = createCollisionHarness();
    stompH.resolve(
      {
        type: "playerMoved",
        x: 100,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 240,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
      },
      [],
      [baseEnemy],
    );
    expect(stompH.outcomes).toEqual(["stomp:1"]);

    const sideH = createCollisionHarness();
    sideH.resolve(
      {
        type: "playerMoved",
        x: 100 - playerBounds.width + 8,
        y: 300,
        prevY: 300,
        vx: 100,
        vy: 0,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
      },
      [],
      [baseEnemy],
    );
    expect(sideH.outcomes).toEqual(["died:enemy"]);

    const tieH = createCollisionHarness();
    tieH.resolve(
      {
        type: "playerMoved",
        x: 100,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 240,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
      },
      [
        {
          id: 5,
          x: 90,
          y: 280,
          width: 84,
          height: platformDefaults.height,
          kind: "dangerous",
        },
      ],
      [baseEnemy],
    );
    expect(tieH.outcomes).toEqual(["died:spike"]);
  });

  it("requires fast-fall stomp to defeat rare helmeted enemies and preserves spike priority", () => {
    const normalStomp = createCollisionHarness();
    normalStomp.resolve(
      {
        type: "playerMoved",
        x: 100,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 240,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
      },
      [],
      [helmetEnemy],
    );
    expect(normalStomp.outcomes).toEqual(["died:enemy"]);

    const fastStomp = createCollisionHarness();
    fastStomp.resolve(
      {
        type: "playerMoved",
        x: 100,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 600,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: true,
      },
      [],
      [helmetEnemy],
    );
    expect(fastStomp.outcomes).toEqual(["stomp:2"]);

    const fastSide = createCollisionHarness();
    fastSide.resolve(
      {
        type: "playerMoved",
        x: 100 - playerBounds.width + 8,
        y: 300,
        prevY: 300,
        vx: 100,
        vy: 400,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: true,
      },
      [],
      [helmetEnemy],
    );
    expect(fastSide.outcomes).toEqual(["died:enemy"]);

    const spikeTie = createCollisionHarness();
    spikeTie.resolve(
      {
        type: "playerMoved",
        x: 100,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 600,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: true,
      },
      [
        {
          id: 5,
          x: 90,
          y: 280,
          width: 84,
          height: platformDefaults.height,
          kind: "dangerous",
        },
      ],
      [helmetEnemy],
    );
    expect(spikeTie.outcomes).toEqual(["died:spike"]);
  });

  it("reverses patrol enemies at host platform edges and removes stomped enemies", () => {
    const loop = new EventLoop<Events>();
    new EnemyManager().connect(loop);
    let snapshot: readonly Enemy[] = [];
    loop.on("enemiesSnapshot", ({ enemies }) => {
      snapshot = enemies;
    });
    loop.emit({
      type: "enemiesReset",
      enemies: [{ ...baseEnemy, x: baseEnemy.maxX - baseEnemy.width - 1 }],
    });
    loop.emit({ type: "move" });
    loop.emit({ type: "spawn" });
    expect(snapshot[0]?.vx).toBeLessThan(0);

    loop.emit({ type: "enemyStomped", enemyId: baseEnemy.id, enemyTop: 300 });
    loop.emit({ type: "spawn" });
    expect(snapshot).toHaveLength(0);
  });

  it("launches player higher from a Bouncy pad fixture without manual jump", () => {
    const loop = new EventLoop<Events>();
    let bounces = 0;
    let maxScore = 0;
    let player: Events["renderPlayer"] | undefined;
    connectClimberWorld(loop);
    let tick = 0;
    loop.on("input", () =>
      loop.emit({
        type: "inputState",
        left: false,
        right: false,
        jumpHeld: tick < 20,
        jumpPressed: tick === 0,
        fastFall: false,
      }),
    );
    loop.on("playerBounced", () => bounces++);
    loop.on("scoreUpdated", ({ score }) => {
      maxScore = Math.max(maxScore, score);
    });
    loop.on("renderPlayer", (e) => {
      player = e;
    });
    loop.emit({ type: "restart", seed: 1, fixture: "bouncy" });
    for (tick = 0; tick < 120; tick++) {
      loop.emit({ type: "advance" });
      loop.emitPhases({ type: "render" });
    }
    expect(bounces).toBeGreaterThanOrEqual(1);
    expect(maxScore).toBeGreaterThanOrEqual(3);
    expect(player?.y).toBeLessThan(startBaselineY - blockHeightPx);
  });

  it("never auto-scrolls camera and only follows peak climbs upward", () => {
    const loop = new EventLoop<Events>();
    new CameraState().connect(loop);
    let top = 0;
    loop.on("cameraUpdated", (e) => {
      top = e.top;
    });
    loop.emit({ type: "restart", seed: 1 });
    loop.emit({
      type: "playerMoved",
      x: 200,
      y: 450,
      prevY: 450,
      vx: 0,
      vy: 0,
      width: 28,
      height: 36,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
    });
    loop.emit({ type: "scoreUpdated", score: 60 });
    for (let i = 0; i < 60; i++) loop.emit({ type: "camera" });
    expect(top).toBe(0);

    // Climbing above followTopRatio (640 * 0.42 = 268.8) moves camera up strictly.
    loop.emit({
      type: "playerMoved",
      x: 200,
      y: 100,
      prevY: 200,
      vx: 0,
      vy: -200,
      width: 28,
      height: 36,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
    });
    loop.emit({ type: "camera" });
    const peakTop = top;
    expect(peakTop).toBeLessThan(0);

    // Dropping down never scrolls the camera back down.
    loop.emit({
      type: "playerMoved",
      x: 200,
      y: 400,
      prevY: 300,
      vx: 0,
      vy: 200,
      width: 28,
      height: 36,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
    });
    loop.emit({ type: "camera" });
    expect(top).toBe(peakTop);
  });

  it("preserves full stomp bounce velocity even when jump is not held", async () => {
    const { Player } = await import("../../src/entities/Player");
    const loop = new EventLoop<Events>();
    new Player().connect(loop);
    let moved: Events["playerMoved"] | undefined;
    loop.on("playerMoved", (e) => {
      moved = e;
    });
    loop.emit({ type: "restart", seed: 1 });
    loop.emit({ type: "enemyStomped", enemyId: 1, enemyTop: 400 });
    loop.emit({
      type: "inputState",
      left: false,
      right: false,
      jumpHeld: false,
      jumpPressed: false,
      fastFall: false,
    });
    loop.emit({ type: "move" });
    // After 1 tick at 1800 px/s^2 gravity, vy is -560 + 30 = -530 (not halved to -280).
    expect(moved?.vy).toBeCloseTo(-530, 0);
  });

  it("halts enemy patrols after death and culls enemies below the camera", () => {
    const loop = new EventLoop<Events>();
    new EnemyManager().connect(loop);
    let snapshot: readonly Enemy[] = [];
    loop.on("enemiesSnapshot", ({ enemies }) => {
      snapshot = enemies;
    });
    loop.emit({
      type: "enemiesReset",
      enemies: [{ ...baseEnemy, x: baseEnemy.minX, vx: -75 }],
    });
    loop.emit({ type: "move" });
    loop.emit({ type: "spawn" });
    expect(snapshot[0]?.vx).toBeGreaterThan(0);

    const frozenX = snapshot[0]?.x;
    loop.emit({ type: "playerDied", reason: "fall" });
    loop.emit({ type: "move" });
    loop.emit({ type: "spawn" });
    expect(snapshot[0]?.x).toBe(frozenX);

    loop.emit({
      type: "cameraUpdated",
      top: -1000,
      bottom: -1000 + viewport.height,
    });
    loop.emit({ type: "spawn" });
    expect(snapshot).toHaveLength(0);
  });
});
