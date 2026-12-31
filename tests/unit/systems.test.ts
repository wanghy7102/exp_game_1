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
import { PickupManager } from "../../src/entities/PickupManager";
import { Player } from "../../src/entities/Player";
import { EventLoop } from "../../src/events/EventLoop";
import type {
  Enemy,
  Events,
  ExtraLifePickup,
  Platform,
} from "../../src/events/types";
import { connectClimberWorld } from "../../src/game/ClimberWorld";
import { CollisionResolver } from "../../src/game/CollisionResolver";
import { findRescuePosition } from "../../src/game/RescuePosition";

/** Build a bare CollisionResolver harness for tie-breaking unit tests. */
function createCollisionHarness() {
  const loop = new EventLoop<Events>();
  new CollisionResolver().connect(loop);
  const outcomes: string[] = [];
  loop.on("playerDied", ({ reason }) => outcomes.push(`died:${reason}`));
  loop.on("playerRescued", ({ reason, livesRemaining }) =>
    outcomes.push(`rescue:${reason}:${livesRemaining}`),
  );
  loop.on("extraLifeCollected", ({ pickupId, lives }) =>
    outcomes.push(`pickup:${pickupId}:${lives}`),
  );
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
      pickups: readonly ExtraLifePickup[] = [],
    ) {
      loop.emit({ type: "platformsSnapshot", platforms });
      loop.emit({ type: "enemiesSnapshot", enemies });
      loop.emit({ type: "pickupsSnapshot", pickups });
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
        invulnerable: false,
        extraLives: 0,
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
        invulnerable: false,
        extraLives: 0,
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
        invulnerable: false,
        extraLives: 0,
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
        invulnerable: false,
        extraLives: 0,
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
        invulnerable: false,
        extraLives: 0,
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
        invulnerable: false,
        extraLives: 0,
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
        invulnerable: false,
        extraLives: 0,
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
      invulnerable: false,
      extraLives: 0,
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
      invulnerable: false,
      extraLives: 0,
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
      invulnerable: false,
      extraLives: 0,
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

  it("removes collected Extra-Life pickups and culls pickups below the camera", () => {
    const loop = new EventLoop<Events>();
    new PickupManager().connect(loop);
    let snapshot: readonly ExtraLifePickup[] = [];
    loop.on("pickupsSnapshot", ({ pickups }) => {
      snapshot = pickups;
    });
    loop.emit({
      type: "pickupsReset",
      pickups: [
        { id: 1, x: 100, y: 500, width: 22, height: 22 },
        { id: 2, x: 100, y: -400, width: 22, height: 22 },
      ],
    });
    loop.emit({
      type: "extraLifeCollected",
      pickupId: 2,
      x: 100,
      y: -400,
      lives: 1,
    });
    loop.emit({ type: "spawn" });
    expect(snapshot.map((p) => p.id)).toEqual([1]);

    loop.emit({
      type: "cameraUpdated",
      top: -1000,
      bottom: -1000 + viewport.height,
    });
    loop.emit({ type: "spawn" });
    expect(snapshot).toHaveLength(0);
  });

  it("rescues on spike, enemy, or fall with extra lives, handles same-tick pickup, and ignores hurts while invulnerable", () => {
    const safeLedge: Platform = {
      id: 10,
      x: 100,
      y: 420,
      width: 192,
      height: platformDefaults.height,
      kind: "normal",
    };
    const spike: Platform = {
      id: 11,
      x: 100,
      y: 300,
      width: 84,
      height: platformDefaults.height,
      kind: "dangerous",
    };
    const pickup: ExtraLifePickup = {
      id: 7,
      x: 110,
      y: 280,
      width: 22,
      height: 22,
    };

    // Same-tick pickup + spike collects first, then rescues with 0 remaining.
    const sameTick = createCollisionHarness();
    sameTick.resolve(
      {
        type: "playerMoved",
        x: 110,
        y: 280,
        prevY: 310,
        vx: 0,
        vy: -100,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
        invulnerable: false,
        extraLives: 0,
      },
      [safeLedge, spike],
      [],
      [pickup],
    );
    expect(sameTick.outcomes).toEqual(["pickup:7:1", "rescue:spike:0"]);

    // Stacking lives: holding 2 lives rescues to 1 on enemy hit.
    const enemyRescue = createCollisionHarness();
    let rescueEvent: Events["playerRescued"] | undefined;
    enemyRescue.loop.on("playerRescued", (e) => {
      rescueEvent = e;
    });
    const enemyOnLedge: Enemy = {
      ...baseEnemy,
      x: 250,
      y: safeLedge.y - enemyBounds.height,
      minX: safeLedge.x,
      maxX: safeLedge.x + safeLedge.width,
    };
    enemyRescue.resolve(
      {
        type: "playerMoved",
        x: 240,
        y: safeLedge.y - enemyBounds.height,
        prevY: safeLedge.y - enemyBounds.height,
        vx: 0,
        vy: 0,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
        invulnerable: false,
        extraLives: 2,
      },
      [safeLedge],
      [enemyOnLedge],
    );
    expect(enemyRescue.outcomes).toEqual(["rescue:enemy:1"]);
    // Player is placed away from enemy on the left side of the safe ledge.
    expect(rescueEvent?.y).toBe(safeLedge.y - playerBounds.height);
    expect(rescueEvent?.x).toBeLessThan(safeLedge.x + safeLedge.width / 2);

    // Fall rescue falls back to lowest visible safe platform.
    const fallRescue = createCollisionHarness();
    fallRescue.resolve(
      {
        type: "playerMoved",
        x: 120,
        y: viewport.height + 10,
        prevY: viewport.height - 20,
        vx: 0,
        vy: 300,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
        invulnerable: false,
        extraLives: 1,
      },
      [safeLedge],
      [],
    );
    expect(fallRescue.outcomes).toEqual(["rescue:fall:0"]);

    // Invulnerable player ignores spike and enemy hurt, while stomps still register.
    const invulnSpike = createCollisionHarness();
    invulnSpike.resolve(
      {
        type: "playerMoved",
        x: 110,
        y: 280,
        prevY: 310,
        vx: 0,
        vy: -100,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
        invulnerable: true,
        extraLives: 0,
      },
      [spike],
      [],
    );
    expect(invulnSpike.outcomes).toEqual([]);

    const invulnStomp = createCollisionHarness();
    invulnStomp.resolve(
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
        invulnerable: true,
        extraLives: 0,
      },
      [],
      [baseEnemy],
    );
    expect(invulnStomp.outcomes).toEqual(["stomp:1"]);
  });

  it("places rescued players visibly above cameraBottom, avoids enemies maximally, and protects all 120 invulnerability ticks", () => {
    const lowHidden: Platform = {
      id: 1,
      x: 100,
      y: viewport.height - 2,
      width: 96,
      height: platformDefaults.height,
      kind: "normal",
    };
    const safeVisible: Platform = {
      id: 2,
      x: 100,
      y: 420,
      width: 96,
      height: platformDefaults.height,
      kind: "normal",
    };
    // Platform hidden inside the bottom edge is excluded; falls back to safeVisible instead.
    const pos = findRescuePosition({
      playerX: 120,
      playerFeetY: viewport.height + 10,
      platforms: [lowHidden, safeVisible],
      enemies: [],
      cameraTop: 0,
      cameraBottom: viewport.height,
    });
    expect(pos.y).toBe(safeVisible.y - playerBounds.height);

    // On a 96 px ledge with an enemy right of center, spawns flush at minOnLedge (100).
    const centerRightEnemy: Enemy = {
      ...baseEnemy,
      x: 135,
      y: safeVisible.y - enemyBounds.height,
      minX: safeVisible.x,
      maxX: safeVisible.x + safeVisible.width,
    };
    const avoidPos = findRescuePosition({
      playerX: 140,
      playerFeetY: 380,
      platforms: [safeVisible],
      enemies: [centerRightEnemy],
      cameraTop: 0,
      cameraBottom: viewport.height,
    });
    expect(avoidPos.x).toBe(safeVisible.x);

    // Player stays invulnerable for all 120 collision ticks and clears on tick 121; restart clears lives.
    const loop = new EventLoop<Events>();
    new Player().connect(loop);
    let lastMoved: Events["playerMoved"] | undefined;
    let lives = -1;
    loop.on("playerMoved", (e) => {
      lastMoved = e;
    });
    loop.on("livesUpdated", (e) => {
      lives = e.lives;
    });
    loop.emit({ type: "restart", seed: 1 });
    loop.emit({
      type: "extraLifeCollected",
      pickupId: 1,
      x: 0,
      y: 0,
      lives: 1,
    });
    expect(lives).toBe(1);
    loop.emit({
      type: "playerRescued",
      x: 100,
      y: 384,
      reason: "spike",
      livesRemaining: 0,
    });
    for (let tick = 1; tick <= 120; tick++) {
      loop.emit({ type: "move" });
      expect(lastMoved?.invulnerable).toBe(true);
    }
    loop.emit({ type: "move" });
    expect(lastMoved?.invulnerable).toBe(false);

    loop.emit({
      type: "extraLifeCollected",
      pickupId: 2,
      x: 0,
      y: 0,
      lives: 1,
    });
    expect(lives).toBe(1);
    loop.emit({ type: "restart", seed: 2 });
    expect(lives).toBe(0);
  });

  it("handles bossBig (10/5 combo) -> 3 bossMid (3/1 combo) -> 9 patrol -> bossDefeated, plus multi-enemy stomp safety", () => {
    const loop = new EventLoop<Events>();
    new EnemyManager().connect(loop);
    let snapshot: readonly Enemy[] = [];
    const defeated: Events["bossDefeated"][] = [];
    loop.on("enemiesSnapshot", ({ enemies }) => {
      snapshot = enemies;
    });
    loop.on("bossDefeated", (e) => defeated.push(e));
    loop.emit({
      type: "enemiesReset",
      enemies: [
        {
          id: 50,
          x: 206,
          y: 444,
          width: 68,
          height: 56,
          vx: 62,
          minX: 6,
          maxX: 474,
          kind: "bossBig",
          hp: 10,
          maxHp: 10,
          bossTier: 100,
        },
      ],
    });

    // 2 fast-fall stomps (4 dmg) + 5 normal stomps (5 dmg) = 9 dmg -> 1 HP left.
    for (let i = 0; i < 2; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: 50,
        enemyTop: 444,
        fastFalling: true,
      });
    }
    for (let i = 0; i < 5; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: 50,
        enemyTop: 444,
        fastFalling: false,
      });
    }
    loop.emit({ type: "spawn" });
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]?.hp).toBe(1);
    expect(defeated).toHaveLength(0);

    // Final normal stomp splits bossBig into 3 bossMid (3 HP each).
    loop.emit({
      type: "enemyStomped",
      enemyId: 50,
      enemyTop: 444,
      fastFalling: false,
    });
    loop.emit({ type: "spawn" });
    expect(snapshot).toHaveLength(3);
    expect(snapshot.every((e) => e.kind === "bossMid" && e.hp === 3)).toBe(
      true,
    );

    // Defeat first bossMid with 1 fast-fall stomp, second with 3 normal, third with 1 normal + 1 fast-fall.
    const [mid0, mid1, mid2] = snapshot;
    if (!mid0 || !mid1 || !mid2) throw new Error("Expected 3 bossMid enemies");
    loop.emit({
      type: "enemyStomped",
      enemyId: mid0.id,
      enemyTop: mid0.y,
      fastFalling: true,
    });
    for (let i = 0; i < 3; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: mid1.id,
        enemyTop: mid1.y,
        fastFalling: false,
      });
    }
    loop.emit({
      type: "enemyStomped",
      enemyId: mid2.id,
      enemyTop: mid2.y,
      fastFalling: false,
    });
    loop.emit({
      type: "enemyStomped",
      enemyId: mid2.id,
      enemyTop: mid2.y,
      fastFalling: true,
    });
    loop.emit({ type: "spawn" });
    expect(snapshot).toHaveLength(9);
    expect(snapshot.every((e) => e.kind === "patrol")).toBe(true);
    expect(defeated).toHaveLength(0);

    // Defeat first 8 patrol enemies -> no bossDefeated yet; 9th emits bossDefeated.
    const regulars = [...snapshot];
    for (let i = 0; i < regulars.length; i++) {
      const target = regulars[i];
      if (!target) continue;
      loop.emit({
        type: "enemyStomped",
        enemyId: target.id,
        enemyTop: target.y,
      });
      if (i < regulars.length - 1) expect(defeated).toHaveLength(0);
    }
    expect(defeated).toEqual([
      { type: "bossDefeated", tierIndex: 100, y: 500 },
    ]);

    // Overlapping dual valid top-stomp never triggers fatal enemy hit.
    const multiStomp = createCollisionHarness();
    multiStomp.resolve(
      {
        type: "playerMoved",
        x: 105,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 240,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
        invulnerable: false,
        extraLives: 0,
      },
      [],
      [baseEnemy, { ...baseEnemy, id: 9, x: 112 }],
    );
    expect(multiStomp.outcomes).toEqual(["stomp:1"]);
  });

  it("maximizes enemy separation during multi-enemy boss rescues", () => {
    const deck: Platform = {
      id: 1,
      x: 6,
      y: 560,
      width: 468,
      height: platformDefaults.height,
      kind: "normal",
    };
    const pos = findRescuePosition({
      playerX: 200,
      playerFeetY: 540,
      platforms: [deck],
      enemies: [
        { ...baseEnemy, id: 1, x: 20, y: 536, minX: 6, maxX: 474 },
        { ...baseEnemy, id: 2, x: 420, y: 536, minX: 6, maxX: 474 },
      ],
      cameraTop: 0,
      cameraBottom: viewport.height,
    });
    expect(pos.x).toBeGreaterThan(150);
    expect(pos.x).toBeLessThan(300);
  });
});
