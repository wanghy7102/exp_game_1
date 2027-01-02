import { describe, expect, it } from "vitest";
import {
  blockHeightPx,
  bossBigConfig,
  bossMidConfig,
  bossBounceConfig,
  enemyBounds,
  extraLifeBounds,
  platformDefaults,
  platformSpikeConfig,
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
import { pickBossBounceVelocity } from "../../src/game/BossBounce";
import {
  bossRushArenaStepBlocks,
  bossRushBigHp,
  bossRushLadderBlocks,
  bossRushMidHp,
} from "../../src/game/BossRushArena";
import { createBigBoss } from "../../src/game/GeneratorEntities";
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
  loop.on("enemyStomped", ({ enemyId, fromBelow }) =>
    outcomes.push(fromBelow ? `under:${enemyId}` : `stomp:${enemyId}`),
  );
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
        {
          id: 1,
          x: 100,
          y: 500,
          width: extraLifeBounds.width,
          height: extraLifeBounds.height,
        },
        {
          id: 2,
          x: 100,
          y: -400,
          width: extraLifeBounds.width,
          height: extraLifeBounds.height,
        },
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
      width: extraLifeBounds.width,
      height: extraLifeBounds.height,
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

  it("handles bossBig (9/5 combo) -> 3 bossMid (3/1 combo) -> 6 patrol -> bossDefeated, plus multi-enemy stomp safety", () => {
    const sampleBossDefeat = (stomps: readonly boolean[]) => {
      const testLoop = new EventLoop<Events>();
      new EnemyManager().connect(testLoop);
      let snap: readonly Enemy[] = [];
      testLoop.on("enemiesSnapshot", ({ enemies }) => {
        snap = enemies;
      });
      testLoop.emit({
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
            hp: 9,
            maxHp: 9,
            bossTier: 100,
          },
        ],
      });
      for (const fastFalling of stomps) {
        testLoop.emit({
          type: "enemyStomped",
          enemyId: 50,
          enemyTop: 444,
          fastFalling,
        });
      }
      testLoop.emit({ type: "spawn" });
      return snap;
    };

    // 8 normal stomps leave 1 HP; 9th splits.
    expect(sampleBossDefeat(Array(8).fill(false))[0]?.hp).toBe(1);
    expect(sampleBossDefeat(Array(9).fill(false))).toHaveLength(3);
    // 4 fast-fall stomps leave 1 HP; 5th splits.
    expect(sampleBossDefeat(Array(4).fill(true))[0]?.hp).toBe(1);
    expect(sampleBossDefeat(Array(5).fill(true))).toHaveLength(3);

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
          hp: 9,
          maxHp: 9,
          bossTier: 100,
        },
      ],
    });

    // 2 fast-fall stomps (4 dmg) + 4 normal stomps (4 dmg) = 8 dmg -> 1 HP left.
    for (let i = 0; i < 2; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: 50,
        enemyTop: 444,
        fastFalling: true,
      });
    }
    for (let i = 0; i < 4; i++) {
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
    expect(snapshot).toHaveLength(6);
    expect(snapshot.every((e) => e.kind === "patrol")).toBe(true);
    expect(defeated).toHaveLength(0);

    // Defeat first 5 patrol enemies -> no bossDefeated yet; 6th emits bossDefeated.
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

  it("forwards fastFalling and deterministic random bounce velocities for boss stomps only", () => {
    const sampleStomps = (seed: number, enemy: Enemy, count: number) => {
      const loop = new EventLoop<Events>();
      new CollisionResolver().connect(loop);
      const stomps: Array<{
        enemyKind?: string;
        fastFalling?: boolean;
        bounceVx?: number;
        bounceVy?: number;
      }> = [];
      loop.on(
        "enemyStomped",
        ({ enemyKind, fastFalling, bounceVx, bounceVy }) => {
          stomps.push({ enemyKind, fastFalling, bounceVx, bounceVy });
        },
      );
      loop.emit({ type: "restart", seed });
      loop.emit({ type: "platformsSnapshot", platforms: [] });
      loop.emit({ type: "enemiesSnapshot", enemies: [enemy] });
      loop.emit({ type: "pickupsSnapshot", pickups: [] });
      for (let i = 0; i < count; i++) {
        loop.emit({
          type: "playerMoved",
          x: 110,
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
        });
        loop.emit({ type: "collide" });
        loop.emit({ type: "resolve" });
      }
      return stomps;
    };

    const bigBoss: Enemy = {
      ...baseEnemy,
      id: 42,
      kind: "bossBig",
      width: bossBigConfig.width,
      height: bossBigConfig.height,
      hp: bossBigConfig.hp,
      maxHp: bossBigConfig.hp,
      bossTier: 100,
    };
    const midBoss: Enemy = {
      ...bigBoss,
      id: 43,
      kind: "bossMid",
      width: 44,
      height: 38,
      hp: 3,
      maxHp: 3,
    };

    const minVx = Math.floor(
      bossBounceConfig.speedPxPerSec * Math.sin(bossBounceConfig.minAngleRad),
    );
    const maxVx = Math.ceil(
      bossBounceConfig.speedPxPerSec * Math.sin(bossBounceConfig.maxAngleRad),
    );
    const minUpVy = -Math.ceil(
      bossBounceConfig.speedPxPerSec * Math.cos(bossBounceConfig.minAngleRad),
    );
    const maxUpVy = -Math.floor(
      bossBounceConfig.speedPxPerSec * Math.cos(bossBounceConfig.maxAngleRad),
    );

    const first = sampleStomps(7, bigBoss, 20);
    const replay = sampleStomps(7, bigBoss, 20);
    expect(replay).toEqual(first);
    expect(first[0]?.enemyKind).toBe("bossBig");
    expect(first[0]?.fastFalling).toBe(true);
    expect(first.some((s) => (s.bounceVx ?? 0) < 0)).toBe(true);
    expect(first.some((s) => (s.bounceVx ?? 0) > 0)).toBe(true);
    for (const stomp of [...first, ...sampleStomps(3, midBoss, 5)]) {
      const absVx = Math.abs(stomp.bounceVx ?? 0);
      const vy = stomp.bounceVy ?? 0;
      expect(absVx).toBeGreaterThanOrEqual(minVx);
      expect(absVx).toBeLessThanOrEqual(maxVx);
      expect(vy).toBeGreaterThanOrEqual(minUpVy);
      expect(vy).toBeLessThanOrEqual(maxUpVy);
      const angle = Math.atan2(absVx, -vy);
      expect(angle).toBeGreaterThanOrEqual(bossBounceConfig.minAngleRad - 0.01);
      expect(angle).toBeLessThanOrEqual(bossBounceConfig.maxAngleRad + 0.01);
    }

    // Re-emitting restart with the same seed resets CollisionResolver's RNG stream.
    const sameInstance = new EventLoop<Events>();
    new CollisionResolver().connect(sameInstance);
    const runBatch: Array<{ bounceVx?: number; bounceVy?: number }> = [];
    sameInstance.on("enemyStomped", ({ bounceVx, bounceVy }) => {
      runBatch.push({ bounceVx, bounceVy });
    });
    const emitStomp = () => {
      sameInstance.emit({ type: "platformsSnapshot", platforms: [] });
      sameInstance.emit({ type: "enemiesSnapshot", enemies: [bigBoss] });
      sameInstance.emit({ type: "pickupsSnapshot", pickups: [] });
      sameInstance.emit({
        type: "playerMoved",
        x: 110,
        y: 300 - playerBounds.height + 6,
        prevY: 300 - playerBounds.height - 4,
        vx: 0,
        vy: 600,
        width: playerBounds.width,
        height: playerBounds.height,
        hasClimbed: true,
        alive: true,
        fastFalling: false,
        invulnerable: false,
        extraLives: 0,
      });
      sameInstance.emit({ type: "collide" });
      sameInstance.emit({ type: "resolve" });
    };
    sameInstance.emit({ type: "restart", seed: 11 });
    emitStomp();
    emitStomp();
    const initialPair = [...runBatch];
    runBatch.length = 0;
    sameInstance.emit({ type: "restart", seed: 11 });
    emitStomp();
    emitStomp();
    expect(runBatch).toEqual(initialPair);

    // Direct boundary checks on pickBossBounceVelocity and patrol RNG silence.
    let rngCalls = 0;
    expect(
      pickBossBounceVelocity("patrol", () => {
        rngCalls++;
        return 0;
      }),
    ).toEqual({});
    expect(rngCalls).toBe(0);
    expect(pickBossBounceVelocity("bossBig", () => 0)).toEqual({
      bounceVx: -Math.round(
        bossBounceConfig.speedPxPerSec * Math.sin(bossBounceConfig.minAngleRad),
      ),
      bounceVy: -Math.round(
        bossBounceConfig.speedPxPerSec * Math.cos(bossBounceConfig.minAngleRad),
      ),
    });
    expect(pickBossBounceVelocity("bossMid", () => 0.5)).toEqual({
      bounceVx: Math.round(
        bossBounceConfig.speedPxPerSec *
          Math.sin(
            0.5 * (bossBounceConfig.minAngleRad + bossBounceConfig.maxAngleRad),
          ),
      ),
      bounceVy: -Math.round(
        bossBounceConfig.speedPxPerSec *
          Math.cos(
            0.5 * (bossBounceConfig.minAngleRad + bossBounceConfig.maxAngleRad),
          ),
      ),
    });

    const patrolStomp = sampleStomps(7, baseEnemy, 1);
    expect(patrolStomp).toEqual([
      {
        enemyKind: "patrol",
        fastFalling: true,
        bounceVx: undefined,
        bounceVy: undefined,
      },
    ]);
  });

  it("prevents enemies on the same deck from passing through each other across collisions and boss splits", () => {
    const assertNonOverlapping = (enemies: readonly Enemy[]) => {
      const byDeck = new Map<number, Enemy[]>();
      for (const e of enemies) {
        expect(e.x).toBeGreaterThanOrEqual(e.minX);
        expect(e.x + e.width).toBeLessThanOrEqual(e.maxX);
        const y = e.y + e.height;
        const list = byDeck.get(y) ?? [];
        list.push(e);
        byDeck.set(y, list);
      }
      for (const list of byDeck.values()) {
        const sorted = [...list].sort((a, b) => a.x - b.x || a.id - b.id);
        for (let i = 0; i < sorted.length - 1; i++) {
          const left = sorted[i];
          const right = sorted[i + 1];
          if (!left || !right) continue;
          expect(left.x + left.width).toBeLessThanOrEqual(right.x);
        }
      }
    };

    const runManager = (initial: readonly Enemy[]) => {
      const loop = new EventLoop<Events>();
      new EnemyManager().connect(loop);
      let snapshot: readonly Enemy[] = [];
      loop.on("enemiesSnapshot", ({ enemies }) => {
        snapshot = enemies;
      });
      loop.emit({ type: "enemiesReset", enemies: initial });
      return {
        loop,
        snap: () => {
          loop.emit({ type: "spawn" });
          return snapshot;
        },
        step: () => loop.emit({ type: "move" }),
      };
    };

    // 1. Head-on collision reverses both enemies without overlap.
    const headOn = runManager([
      { ...baseEnemy, id: 1, x: 100, minX: 6, maxX: 474, vx: 80 },
      { ...baseEnemy, id: 2, x: 140, minX: 6, maxX: 474, vx: -80 },
    ]);
    let sawBounce = false;
    for (let i = 0; i < 120; i++) {
      headOn.step();
      const s = headOn.snap();
      assertNonOverlapping(s);
      if ((s[0]?.vx ?? 0) < 0 && (s[1]?.vx ?? 0) > 0) sawBounce = true;
    }
    expect(sawBounce).toBe(true);

    // 2. Rear overtake bounces faster enemy off slower enemy ahead.
    const overtake = runManager([
      { ...baseEnemy, id: 1, x: 100, minX: 6, maxX: 474, vx: 120 },
      { ...baseEnemy, id: 2, x: 132, minX: 6, maxX: 474, vx: 40 },
    ]);
    let bouncedBack = false;
    for (let i = 0; i < 30; i++) {
      overtake.step();
      const s = overtake.snap();
      assertNonOverlapping(s);
      if ((s[0]?.vx ?? 0) < 0) bouncedBack = true;
    }
    expect(bouncedBack).toBe(true);

    // 3. Wall-adjacent bossBig split into 3 bossMid -> 6 patrol stays separated for 300 ticks.
    const boss = runManager([
      {
        id: 50,
        x: 6,
        y: 444,
        width: 68,
        height: 56,
        vx: 62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 1,
        maxHp: 9,
        bossTier: 100,
      },
    ]);
    boss.loop.emit({ type: "enemyStomped", enemyId: 50, enemyTop: 444 });
    const mids = boss.snap();
    expect(mids).toHaveLength(3);
    assertNonOverlapping(mids);
    for (const mid of mids) {
      boss.loop.emit({
        type: "enemyStomped",
        enemyId: mid.id,
        enemyTop: mid.y,
        fastFalling: true,
      });
    }
    const minions = boss.snap();
    expect(minions).toHaveLength(6);
    assertNonOverlapping(minions);
    for (let i = 0; i < 300; i++) {
      boss.step();
      assertNonOverlapping(boss.snap());
    }

    // 4. Enemies on different decks pass horizontally without interfering.
    const stacked = runManager([
      { ...baseEnemy, id: 1, x: 100, y: 276, minX: 6, maxX: 474, vx: 80 },
      { ...baseEnemy, id: 2, x: 140, y: 340, minX: 6, maxX: 474, vx: -80 },
    ]);
    for (let i = 0; i < 40; i++) stacked.step();
    const stackedSnap = stacked.snap();
    expect(stackedSnap[0]?.vx).toBe(80);
    expect(stackedSnap[1]?.vx).toBe(-80);
    expect(stackedSnap[0]?.x).toBeGreaterThan(stackedSnap[1]?.x ?? 999);

    // 5. Stationary enemy never receives -0 velocity when struck.
    const still = runManager([
      { ...baseEnemy, id: 1, x: 100, minX: 6, maxX: 474, vx: 0 },
      { ...baseEnemy, id: 2, x: 120, minX: 6, maxX: 474, vx: -80 },
    ]);
    still.step();
    const stillSnap = still.snap();
    assertNonOverlapping(stillSnap);
    expect(Object.is(stillSnap[0]?.vx, 0)).toBe(true);
    expect(stillSnap[1]?.vx).toBe(80);

    // 6. Right-wall bossBig split into 3 bossMid -> 6 patrol stays separated and preserves input order.
    const rightBoss = runManager([
      {
        id: 60,
        x: 406,
        y: 444,
        width: 68,
        height: 56,
        vx: -62,
        minX: 6,
        maxX: 474,
        kind: "bossBig",
        hp: 1,
        maxHp: 9,
        bossTier: 100,
      },
    ]);
    rightBoss.loop.emit({ type: "enemyStomped", enemyId: 60, enemyTop: 444 });
    const rightMids = rightBoss.snap();
    expect(rightMids).toHaveLength(3);
    assertNonOverlapping(rightMids);
    for (const mid of rightMids) {
      rightBoss.loop.emit({
        type: "enemyStomped",
        enemyId: mid.id,
        enemyTop: mid.y,
        fastFalling: true,
      });
    }
    const rightMinions = rightBoss.snap();
    expect(rightMinions).toHaveLength(6);
    assertNonOverlapping(rightMinions);
    for (let i = 0; i < 120; i++) {
      rightBoss.step();
      assertNonOverlapping(rightBoss.snap());
    }
    const orderCheck = runManager([
      { ...baseEnemy, id: 9, x: 200, minX: 6, maxX: 474, vx: -80 },
      { ...baseEnemy, id: 2, x: 100, minX: 6, maxX: 474, vx: 80 },
    ]);
    orderCheck.step();
    expect(orderCheck.snap().map((e) => e.id)).toEqual([9, 2]);
  });

  it("runs Boss Rush ladder loop: no stars, 4-block ladder to waiting boss arenas, smooth camera pan, and mode switching", () => {
    const loop = new EventLoop<Events>();
    connectClimberWorld(loop);
    let platforms: readonly Platform[] = [];
    let enemies: readonly Enemy[] = [];
    let pickups: readonly ExtraLifePickup[] = [];
    let droppedIds: readonly number[] = [];
    let droppedLayers: readonly number[] | undefined;
    let cameraTop = -1;
    let score = -1;
    let player: Events["renderPlayer"] | undefined;
    loop.on("platformsSnapshot", (e) => {
      platforms = e.platforms;
    });
    loop.on("enemiesSnapshot", (e) => {
      enemies = e.enemies;
    });
    loop.on("pickupsSnapshot", (e) => {
      pickups = e.pickups;
    });
    loop.on("platformsDropped", (e) => {
      droppedIds = e.platformIds;
      droppedLayers = e.platformLayers;
    });
    loop.on("renderCamera", (e) => {
      cameraTop = e.top;
    });
    loop.on("renderScore", (e) => {
      score = e.score;
    });
    loop.on("renderPlayer", (e) => {
      player = e;
    });

    let input: Events["inputState"] = {
      type: "inputState",
      left: false,
      right: false,
      jumpHeld: false,
      jumpPressed: false,
      fastFall: false,
    };
    loop.on("input", () => loop.emit(input));

    loop.emit({ type: "restart", seed: 7, mode: "bossRush" });
    loop.emit({ type: "advance" });
    loop.emitPhases({ type: "render" });

    // Single full-width floor, locked camera, Wave 1 bossBig spawned on right, zero pickups.
    expect(platforms).toHaveLength(1);
    expect(platforms[0]?.y).toBe(startBaselineY);
    expect(enemies).toHaveLength(1);
    expect(enemies[0]?.kind).toBe("bossBig");
    expect(enemies[0]?.hp).toBe(bossBigConfig.hp);
    expect(enemies[0]?.bossTier).toBe(1);
    expect(enemies[0]?.x).toBeGreaterThan(viewport.width / 2);
    expect(enemies[0]?.vx).toBeLessThan(0);
    expect(pickups).toHaveLength(0);
    expect(cameraTop).toBe(0);
    expect(score).toBe(0);

    // Jumping upward never awards score or moves the camera in Boss Rush.
    input = { ...input, jumpHeld: true, jumpPressed: true };
    loop.emit({ type: "advance" });
    input = { ...input, jumpPressed: false };
    for (let i = 0; i < 20; i++) loop.emit({ type: "advance" });
    loop.emitPhases({ type: "render" });
    expect(player?.y).toBeLessThan(startBaselineY - blockHeightPx);
    expect(cameraTop).toBe(0);
    expect(score).toBe(0);

    const clearCurrentWave = () => {
      const boss = enemies[0];
      if (!boss) throw new Error("Expected wave bossBig");
      const bigStomps = Math.ceil(
        (boss.hp ?? bossBigConfig.hp) / bossBigConfig.fastFallStompDamage,
      );
      for (let i = 0; i < bigStomps; i++) {
        loop.emit({
          type: "enemyStomped",
          enemyId: boss.id,
          enemyTop: boss.y,
          fastFalling: true,
        });
      }
      loop.emit({ type: "spawn" });
      for (const mid of [...enemies]) {
        const midStomps = Math.ceil(
          (mid.hp ?? bossMidConfig.hp) / bossMidConfig.fastFallStompDamage,
        );
        for (let i = 0; i < midStomps; i++) {
          loop.emit({
            type: "enemyStomped",
            enemyId: mid.id,
            enemyTop: mid.y,
            fastFalling: true,
          });
        }
      }
      loop.emit({ type: "spawn" });
      for (const minion of [...enemies]) {
        loop.emit({
          type: "enemyStomped",
          enemyId: minion.id,
          enemyTop: minion.y,
        });
      }
      loop.emit({ type: "spawn" });
      loop.emitPhases({ type: "render" });
    };

    // Clearing Wave 1 scores +1, spawns NO stars, drops 4 centered ladder blocks + Arena 2 + waiting Boss 2.
    clearCurrentWave();
    expect(score).toBe(1);
    expect(pickups).toHaveLength(0);
    const arena2Y = startBaselineY - bossRushArenaStepBlocks * blockHeightPx;
    expect(platforms).toHaveLength(1 + bossRushLadderBlocks + 1);
    expect(droppedIds).toHaveLength(bossRushLadderBlocks + 1);
    expect(droppedLayers).toEqual([0, 1, 2, 3, 4]);
    const ladder2 = platforms.slice(1, 1 + bossRushLadderBlocks);
    expect(ladder2.map((p) => p.y)).toEqual([
      startBaselineY - blockHeightPx,
      startBaselineY - blockHeightPx * 2,
      startBaselineY - blockHeightPx * 3,
      startBaselineY - blockHeightPx * 4,
    ]);
    expect(
      ladder2.every(
        (p) =>
          p.width === platformDefaults.normalWidth &&
          p.x === Math.round((viewport.width - p.width) / 2),
      ),
    ).toBe(true);
    const arena2 = platforms[platforms.length - 1];
    expect(arena2?.y).toBe(arena2Y);
    expect(enemies).toHaveLength(1);
    expect(enemies[0]?.bossTier).toBe(2);
    expect(enemies[0]?.hp).toBe(11);
    expect(enemies[0]?.maxHp).toBe(11);
    expect(enemies[0]?.splitHp).toBe(3);
    expect(enemies[0]?.x).toBeGreaterThan(viewport.width / 2);
    expect(enemies[0]?.vx).toBe(0);

    // Camera unlocks peak-follow while climbing the upper ladder before landing on Arena 2.
    loop.emit({
      type: "playerMoved",
      x: 226,
      y: arena2Y - playerBounds.height,
      prevY: arena2Y,
      vx: 0,
      vy: -200,
      width: playerBounds.width,
      height: playerBounds.height,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
      invulnerable: false,
      extraLives: 0,
    });
    loop.emit({ type: "camera" });
    loop.emitPhases({ type: "render" });
    expect(cameraTop).toBeLessThan(0);
    expect(cameraTop).toBeGreaterThan(arena2Y - startBaselineY);

    // Landing on Arena 2 wakes Boss 2 and smoothly glides cameraTop up to -320.
    if (!arena2) throw new Error("Expected Arena 2 platform");
    loop.emit({
      type: "playerLanded",
      platformId: arena2.id,
      platformTop: arena2.y,
      impactVy: 200,
    });
    loop.emit({ type: "spawn" });
    expect(enemies[0]?.vx).toBeLessThan(0);
    for (let i = 0; i < 60; i++) loop.emit({ type: "camera" });
    loop.emitPhases({ type: "render" });
    expect(cameraTop).toBe(arena2Y - startBaselineY);

    // Clearing Wave 2 spawns another 4-block ladder + Arena 3 (-80) + waiting Boss 3.
    clearCurrentWave();
    expect(score).toBe(2);
    expect(pickups).toHaveLength(0);
    const arena3Y = arena2Y - bossRushArenaStepBlocks * blockHeightPx;
    const arena3 = platforms[platforms.length - 1];
    expect(arena3?.y).toBe(arena3Y);
    expect(enemies).toHaveLength(1);
    expect(enemies[0]?.bossTier).toBe(3);
    expect(enemies[0]?.hp).toBe(13);
    expect(enemies[0]?.maxHp).toBe(13);
    expect(enemies[0]?.splitHp).toBe(4);
    expect(enemies[0]?.vx).toBe(0);

    if (!arena3) throw new Error("Expected Arena 3 platform");
    loop.emit({
      type: "playerLanded",
      platformId: arena3.id,
      platformTop: arena3.y,
      impactVy: 200,
    });
    loop.emit({ type: "spawn" });
    expect(enemies[0]?.vx).toBeLessThan(0);
    for (let i = 0; i < 60; i++) loop.emit({ type: "camera" });
    loop.emitPhases({ type: "render" });
    expect(cameraTop).toBe(arena3Y - startBaselineY);

    // Switching back to Climb restores multi-tier generation.
    loop.emit({ type: "restart", seed: 7, mode: "climb" });
    loop.emit({ type: "advance" });
    loop.emitPhases({ type: "render" });
    expect(platforms.length).toBeGreaterThan(1);
    expect(enemies.every((e) => e.kind === "patrol")).toBe(true);
    expect(score).toBe(0);

    // Death halts further Boss Rush arena unlocking.
    loop.emit({ type: "restart", seed: 9, mode: "bossRush" });
    loop.emit({ type: "spawn" });
    loop.emit({ type: "playerDied", reason: "enemy" });
    loop.emit({ type: "bossDefeated", tierIndex: 1, y: startBaselineY });
    loop.emit({ type: "spawn" });
    expect(platforms).toHaveLength(1);
    expect(enemies).toHaveLength(1);
  });

  it("scales Boss Rush boss HP each wave while leaving Climb bosses at base HP", () => {
    expect([-2, 0, 1, 1.9, 2, 3, 4, 5, 6].map(bossRushBigHp)).toEqual([
      9, 9, 9, 9, 11, 13, 15, 17, 19,
    ]);
    expect([-2, 0, 1, 1.9, 2, 3, 4, 5, 6].map(bossRushMidHp)).toEqual([
      3, 3, 3, 3, 3, 4, 4, 5, 5,
    ]);
    expect(bossRushBigHp(Number.NaN)).toBe(9);
    expect(bossRushMidHp(Number.NaN)).toBe(3);
    expect(bossRushBigHp(Number.POSITIVE_INFINITY)).toBe(9);
    expect(bossRushMidHp(Number.POSITIVE_INFINITY)).toBe(3);

    const loop = new EventLoop<Events>();
    connectClimberWorld(loop);
    let platforms: readonly Platform[] = [];
    let enemies: readonly Enemy[] = [];
    loop.on("platformsSnapshot", (e) => {
      platforms = e.platforms;
    });
    loop.on("enemiesSnapshot", (e) => {
      enemies = e.enemies;
    });

    loop.emit({ type: "restart", seed: 11, mode: "bossRush" });
    loop.emit({ type: "spawn" });

    // Wave 1: 9 HP bossBig -> three 3 HP bossMid -> six 1 HP patrol minions.
    const boss1 = enemies[0];
    if (!boss1) throw new Error("Expected Wave 1 bossBig");
    expect(boss1.hp).toBe(9);
    expect(boss1.maxHp).toBe(9);
    for (let i = 0; i < 5; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: boss1.id,
        enemyTop: boss1.y,
        fastFalling: true,
      });
    }
    loop.emit({ type: "spawn" });
    expect(enemies).toHaveLength(3);
    expect(enemies.every((e) => e.kind === "bossMid" && e.hp === 3)).toBe(true);
    for (const mid of [...enemies]) {
      loop.emit({
        type: "enemyStomped",
        enemyId: mid.id,
        enemyTop: mid.y,
        fastFalling: true,
      });
    }
    loop.emit({ type: "spawn" });
    expect(enemies).toHaveLength(6);
    expect(enemies.every((e) => e.kind === "patrol" && e.hp === 1)).toBe(true);
    for (const minion of [...enemies]) {
      loop.emit({
        type: "enemyStomped",
        enemyId: minion.id,
        enemyTop: minion.y,
      });
    }
    loop.emit({ type: "spawn" });

    // Wave 2: 11 HP bossBig survives 5 fast-falls (1 HP left), splits on 6th into 3 HP bossMid.
    const boss2 = enemies[0];
    const arena2 = platforms[platforms.length - 1];
    if (!boss2 || !arena2) throw new Error("Expected Wave 2 boss and arena");
    expect(boss2.hp).toBe(11);
    expect(boss2.maxHp).toBe(11);
    loop.emit({
      type: "playerLanded",
      platformId: arena2.id,
      platformTop: arena2.y,
      impactVy: 200,
    });
    for (let i = 0; i < 5; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: boss2.id,
        enemyTop: boss2.y,
        fastFalling: true,
      });
    }
    loop.emit({ type: "spawn" });
    expect(enemies).toHaveLength(1);
    expect(enemies[0]?.kind).toBe("bossBig");
    expect(enemies[0]?.hp).toBe(1);
    loop.emit({
      type: "enemyStomped",
      enemyId: boss2.id,
      enemyTop: boss2.y,
      fastFalling: true,
    });
    loop.emit({ type: "spawn" });
    expect(enemies).toHaveLength(3);
    expect(enemies.every((e) => e.kind === "bossMid" && e.hp === 3)).toBe(true);
    for (const mid of [...enemies]) {
      loop.emit({
        type: "enemyStomped",
        enemyId: mid.id,
        enemyTop: mid.y,
        fastFalling: true,
      });
    }
    loop.emit({ type: "spawn" });
    for (const minion of [...enemies]) {
      loop.emit({
        type: "enemyStomped",
        enemyId: minion.id,
        enemyTop: minion.y,
      });
    }
    loop.emit({ type: "spawn" });

    // Wave 3: 13 HP bossBig survives 6 fast-falls (1 HP left), splits on 7th into 4 HP bossMid.
    const boss3 = enemies[0];
    if (!boss3) throw new Error("Expected Wave 3 bossBig");
    expect(boss3.hp).toBe(13);
    expect(boss3.maxHp).toBe(13);
    for (let i = 0; i < 6; i++) {
      loop.emit({
        type: "enemyStomped",
        enemyId: boss3.id,
        enemyTop: boss3.y,
        fastFalling: true,
      });
    }
    loop.emit({ type: "spawn" });
    expect(enemies).toHaveLength(1);
    expect(enemies[0]?.kind).toBe("bossBig");
    expect(enemies[0]?.hp).toBe(1);
    loop.emit({
      type: "enemyStomped",
      enemyId: boss3.id,
      enemyTop: boss3.y,
      fastFalling: true,
    });
    loop.emit({ type: "spawn" });
    expect(enemies).toHaveLength(3);
    expect(
      enemies.every((e) => e.kind === "bossMid" && e.hp === 4 && e.maxHp === 4),
    ).toBe(true);
    const firstMid = enemies[0];
    if (!firstMid) throw new Error("Expected Wave 3 bossMid");
    loop.emit({
      type: "enemyStomped",
      enemyId: firstMid.id,
      enemyTop: firstMid.y,
      fastFalling: true,
    });
    loop.emit({ type: "spawn" });
    expect(enemies.find((e) => e.id === firstMid.id)?.hp).toBe(1);
    loop.emit({
      type: "enemyStomped",
      enemyId: firstMid.id,
      enemyTop: firstMid.y,
      fastFalling: true,
    });
    loop.emit({ type: "spawn" });
    const patrols = enemies.filter((e) => e.kind === "patrol");
    expect(patrols).toHaveLength(2);
    expect(patrols.every((e) => e.hp === 1 && e.maxHp === 1)).toBe(true);

    // Climb mode bosses (createBigBoss without splitHp) stay fixed at 9 HP -> 3 HP -> 1 HP.
    const climbLoop = new EventLoop<Events>();
    new EnemyManager().connect(climbLoop);
    let climbEnemies: readonly Enemy[] = [];
    climbLoop.on("enemiesSnapshot", (e) => {
      climbEnemies = e.enemies;
    });
    const climbBoss = createBigBoss(1, startBaselineY, 100);
    expect(climbBoss.hp).toBe(bossBigConfig.hp);
    expect(climbBoss.maxHp).toBe(bossBigConfig.hp);
    expect(climbBoss.splitHp).toBeUndefined();
    climbLoop.emit({ type: "enemiesReset", enemies: [climbBoss] });
    for (let i = 0; i < 5; i++) {
      climbLoop.emit({
        type: "enemyStomped",
        enemyId: climbBoss.id,
        enemyTop: climbBoss.y,
        fastFalling: true,
      });
    }
    climbLoop.emit({ type: "spawn" });
    expect(climbEnemies).toHaveLength(3);
    expect(
      climbEnemies.every(
        (e) =>
          e.kind === "bossMid" &&
          e.hp === bossMidConfig.hp &&
          e.maxHp === bossMidConfig.hp,
      ),
    ).toBe(true);

    // Invalid splitHp values (<= 0 or NaN) clamp/fallback safely.
    climbLoop.emit({
      type: "enemiesReset",
      enemies: [{ ...climbBoss, id: 2, hp: 1, maxHp: 1, splitHp: 0 }],
    });
    climbLoop.emit({ type: "enemyStomped", enemyId: 2, enemyTop: climbBoss.y });
    climbLoop.emit({ type: "spawn" });
    expect(climbEnemies.every((e) => e.kind === "bossMid" && e.hp === 1)).toBe(
      true,
    );

    climbLoop.emit({
      type: "enemiesReset",
      enemies: [{ ...climbBoss, id: 3, hp: 1, maxHp: 1, splitHp: Number.NaN }],
    });
    climbLoop.emit({ type: "enemyStomped", enemyId: 3, enemyTop: climbBoss.y });
    climbLoop.emit({ type: "spawn" });
    expect(
      climbEnemies.every(
        (e) => e.kind === "bossMid" && e.hp === bossMidConfig.hp,
      ),
    ).toBe(true);
  });

  it("lets regular patrol enemies be defeated from underneath without affecting bosses or side hits", () => {
    const basePlayer: Events["playerMoved"] = {
      type: "playerMoved",
      x: 100,
      y: 300 + enemyBounds.height - 6,
      prevY: 300 + enemyBounds.height + 4,
      vx: 0,
      vy: -320,
      width: playerBounds.width,
      height: playerBounds.height,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
      invulnerable: false,
      extraLives: 0,
    };

    // Regular patrol enemy hit from underneath is defeated with fromBelow.
    const patrolH = createCollisionHarness();
    patrolH.resolve(basePlayer, [], [baseEnemy]);
    expect(patrolH.outcomes).toEqual(["under:1"]);

    // Multiple patrol enemies hit from underneath on the same tick are all defeated.
    const multiH = createCollisionHarness();
    multiH.resolve(
      basePlayer,
      [],
      [baseEnemy, { ...baseEnemy, id: 2, x: 112 }],
    );
    expect(multiH.outcomes).toEqual(["under:1", "under:2"]);

    // Bosses (bossBig and bossMid) are NOT hurtable from underneath.
    const bigBoss: Enemy = {
      id: 10,
      x: 100,
      y: 268,
      width: bossBigConfig.width,
      height: bossBigConfig.height,
      vx: -bossBigConfig.speedPxPerSec,
      minX: 6,
      maxX: 474,
      kind: "bossBig",
      hp: bossBigConfig.hp,
      maxHp: bossBigConfig.hp,
    };
    const bigH = createCollisionHarness();
    bigH.resolve(basePlayer, [], [bigBoss]);
    expect(bigH.outcomes).toEqual(["died:enemy"]);

    const midBoss: Enemy = {
      ...bigBoss,
      id: 11,
      y: 286,
      width: bossMidConfig.width,
      height: bossMidConfig.height,
      kind: "bossMid",
      hp: bossMidConfig.hp,
      maxHp: bossMidConfig.hp,
    };
    const midH = createCollisionHarness();
    midH.resolve(basePlayer, [], [midBoss]);
    expect(midH.outcomes).toEqual(["died:enemy"]);

    // Ascending side hit from the same platform remains lethal.
    const sideJumpH = createCollisionHarness();
    sideJumpH.resolve(
      {
        ...basePlayer,
        x: 100 - playerBounds.width + 6,
        y: 300,
        prevY:
          300 + enemyBounds.height - enemyBounds.underneathHitTolerancePx - 1,
      },
      [],
      [baseEnemy],
    );
    expect(sideJumpH.outcomes).toEqual(["died:enemy"]);

    // Simultaneous dangerous spike overrides underneath hit.
    const spikeTieH = createCollisionHarness();
    spikeTieH.resolve(
      basePlayer,
      [
        {
          id: 5,
          x: 90,
          y: 318,
          width: 84,
          height: platformDefaults.height,
          kind: "dangerous",
        },
      ],
      [baseEnemy],
    );
    expect(spikeTieH.outcomes).toEqual(["died:spike"]);

    // Simultaneous lethal boss underside contact overrides patrol underneath hit.
    const bossTieH = createCollisionHarness();
    bossTieH.resolve(basePlayer, [], [baseEnemy, bigBoss]);
    expect(bossTieH.outcomes).toEqual(["died:enemy"]);

    // Stage-3 patrol minion defeated from underneath triggers bossDefeated when last.
    const minionLoop = new EventLoop<Events>();
    new EnemyManager().connect(minionLoop);
    let defeatedTier: number | undefined;
    minionLoop.on("bossDefeated", ({ tierIndex }) => {
      defeatedTier = tierIndex;
    });
    minionLoop.emit({
      type: "enemiesReset",
      enemies: [{ ...baseEnemy, id: 77, hp: 1, maxHp: 1, bossTier: 100 }],
    });
    minionLoop.emit({
      type: "enemyStomped",
      enemyId: 77,
      enemyTop: 300,
      enemyKind: "patrol",
      fastFalling: false,
      fromBelow: true,
    });
    expect(defeatedTier).toBe(100);

    // Exact boundary prevY === enemy.bottom - underneathHitTolerancePx counts as underneath.
    const exactBoundaryH = createCollisionHarness();
    exactBoundaryH.resolve(
      {
        ...basePlayer,
        y: 300 + enemyBounds.height - 12,
        prevY: 300 + enemyBounds.height - enemyBounds.underneathHitTolerancePx,
      },
      [],
      [baseEnemy],
    );
    expect(exactBoundaryH.outcomes).toEqual(["under:1"]);

    // Exact apex vy === 0 overlapping a patrol bottom remains fatal.
    const apexH = createCollisionHarness();
    apexH.resolve({ ...basePlayer, vy: 0 }, [], [baseEnemy]);
    expect(apexH.outcomes).toEqual(["died:enemy"]);

    // Same-tick pickup + underneath + spike resolves rescue first and overrides fromBelow.
    const rescueTieH = createCollisionHarness();
    rescueTieH.resolve(
      basePlayer,
      [
        {
          id: 5,
          x: 90,
          y: 318,
          width: 84,
          height: platformDefaults.height,
          kind: "dangerous",
        },
        {
          id: 6,
          x: 6,
          y: startBaselineY,
          width: 468,
          height: platformDefaults.height,
          kind: "normal",
        },
      ],
      [baseEnemy],
      [{ id: 9, x: 100, y: 310, width: 28, height: 28 }],
    );
    expect(rescueTieH.outcomes).toEqual(["pickup:9:1", "rescue:spike:0"]);

    // Invulnerable player still defeats overlapping patrol from underneath while ignoring spikes.
    const invulnH = createCollisionHarness();
    invulnH.resolve(
      { ...basePlayer, invulnerable: true },
      [
        {
          id: 5,
          x: 90,
          y: 318,
          width: 84,
          height: platformDefaults.height,
          kind: "dangerous",
        },
      ],
      [baseEnemy],
    );
    expect(invulnH.outcomes).toEqual(["under:1"]);

    // Two Stage-3 patrol minions hit from underneath on the same tick emit bossDefeated once.
    const multiMinionLoop = new EventLoop<Events>();
    new CollisionResolver().connect(multiMinionLoop);
    new EnemyManager().connect(multiMinionLoop);
    let multiBossDefeats = 0;
    multiMinionLoop.on("bossDefeated", ({ tierIndex }) => {
      expect(tierIndex).toBe(100);
      multiBossDefeats++;
    });
    multiMinionLoop.emit({ type: "restart", seed: 1 });
    multiMinionLoop.emit({
      type: "enemiesReset",
      enemies: [
        { ...baseEnemy, id: 78, hp: 1, maxHp: 1, bossTier: 100 },
        { ...baseEnemy, id: 79, x: 112, hp: 1, maxHp: 1, bossTier: 100 },
      ],
    });
    multiMinionLoop.emit({ type: "spawn" });
    multiMinionLoop.emit(basePlayer);
    multiMinionLoop.emit({ type: "collide" });
    multiMinionLoop.emit({ type: "resolve" });
    expect(multiBossDefeats).toBe(1);
  });

  it("jumps up through a patrol enemy on an overhead ledge, defeats it cleanly, and lands above", () => {
    const loop = new EventLoop<Events>();
    connectClimberWorld(loop);
    let alive = true;
    let fromBelowHits = 0;
    let enemies: readonly Enemy[] = [];
    let playerY = startBaselineY - playerBounds.height;
    let landedAbove = false;
    const ledgeY = startBaselineY - blockHeightPx;
    loop.on("playerDied", () => {
      alive = false;
    });
    loop.on("enemyStomped", ({ fromBelow }) => {
      if (fromBelow) fromBelowHits++;
    });
    loop.on("enemiesSnapshot", (e) => {
      enemies = e.enemies;
    });
    loop.on("playerMoved", (e) => {
      playerY = e.y;
    });
    loop.on("playerLanded", ({ platformId }) => {
      if (platformId === 99) landedAbove = true;
    });
    let input: Events["inputState"] = {
      type: "inputState",
      left: false,
      right: false,
      jumpHeld: false,
      jumpPressed: false,
      fastFall: false,
    };
    loop.on("input", () => loop.emit(input));

    loop.emit({ type: "restart", seed: 1, fixture: "stomp" });
    loop.emit({
      type: "platformsReset",
      platforms: [
        {
          id: 1,
          x: 6,
          y: startBaselineY,
          width: 468,
          height: platformDefaults.height,
          kind: "normal",
        },
        {
          id: 99,
          x: 180,
          y: ledgeY,
          width: platformDefaults.normalWidth,
          height: platformDefaults.height,
          kind: "normal",
        },
      ],
    });
    loop.emit({
      type: "enemiesReset",
      enemies: [
        {
          id: 55,
          x: 226,
          y: ledgeY - enemyBounds.height,
          width: enemyBounds.width,
          height: enemyBounds.height,
          vx: 0,
          minX: 180,
          maxX: 180 + platformDefaults.normalWidth,
          kind: "patrol",
        },
      ],
    });

    input = { ...input, jumpHeld: true, jumpPressed: true };
    loop.emit({ type: "advance" });
    input = { ...input, jumpPressed: false };
    let maxRiseAfterHit: number | undefined;
    for (let i = 0; i < 60; i++) {
      const prevHits = fromBelowHits;
      const prevY = playerY;
      loop.emit({ type: "advance" });
      if (prevHits === 0 && fromBelowHits === 1) {
        // Must continue rising naturally without teleporting above enemyTop.
        expect(playerY).toBeLessThan(prevY);
        expect(playerY).toBeGreaterThan(
          ledgeY - enemyBounds.height - playerBounds.height,
        );
        maxRiseAfterHit = playerY;
      } else if (maxRiseAfterHit !== undefined && i < 20) {
        maxRiseAfterHit = Math.min(maxRiseAfterHit, playerY);
      }
    }
    expect(alive).toBe(true);
    expect(fromBelowHits).toBe(1);
    expect(enemies).toHaveLength(0);
    expect(maxRiseAfterHit).toBeLessThan(ledgeY - playerBounds.height);
    expect(landedAbove).toBe(true);
  });

  it("handles localized surface spikes on Normal platforms for landing, lethality, forgiveness, invulnerability, and rescue", () => {
    const spikedRight: Platform = {
      id: 40,
      x: 100,
      y: 400,
      width: platformDefaults.normalWidth,
      height: platformDefaults.height,
      kind: "normal",
      spikes: {
        offsetX: platformDefaults.normalWidth - platformSpikeConfig.widthPx,
        width: platformSpikeConfig.widthPx,
      },
    };
    const spikeLeft =
      spikedRight.x +
      (spikedRight.spikes?.offsetX ?? 0) +
      platformSpikeConfig.hitboxInsetPx;
    const basePlayer: Events["playerMoved"] = {
      type: "playerMoved",
      x: 108,
      y: 400 - playerBounds.height + 2,
      prevY: 400 - playerBounds.height - 6,
      vx: 0,
      vy: 200,
      width: playerBounds.width,
      height: playerBounds.height,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
      invulnerable: false,
      extraLives: 0,
    };

    // Landing on the safe stone portion succeeds normally.
    const safeH = createCollisionHarness();
    safeH.resolve(basePlayer, [spikedRight], []);
    expect(safeH.outcomes).toEqual(["land:40"]);

    // Grazing within the 2 px horizontal triangle-tip forgiveness stays safe.
    const grazeH = createCollisionHarness();
    grazeH.resolve(
      { ...basePlayer, x: spikeLeft - playerBounds.width },
      [spikedRight],
      [],
    );
    expect(grazeH.outcomes).toEqual(["land:40"]);

    // Stepping into the active spike patch triggers spike death.
    const hitH = createCollisionHarness();
    hitH.resolve(
      { ...basePlayer, x: spikeLeft - playerBounds.width + 1 },
      [spikedRight],
      [],
    );
    expect(hitH.outcomes).toEqual(["died:spike"]);

    // Ascending up through a spiked Normal ledge from below does NOT trigger the spikes.
    const ascendH = createCollisionHarness();
    ascendH.resolve(
      {
        ...basePlayer,
        x: spikeLeft - playerBounds.width + 6,
        y: 400 - platformSpikeConfig.heightPx,
        prevY: 400 + 8,
        vy: -320,
      },
      [spikedRight],
      [],
    );
    expect(ascendH.outcomes).toEqual([]);

    // Grounded walk-in into the active spike patch triggers spike death.
    const walkH = createCollisionHarness();
    walkH.resolve(
      {
        ...basePlayer,
        x: spikeLeft - playerBounds.width + 4,
        y: 400 - playerBounds.height,
        prevY: 400 - playerBounds.height,
        vy: 0,
      },
      [spikedRight],
      [],
    );
    expect(walkH.outcomes).toEqual(["died:spike"]);

    // Invulnerable player lands cleanly on the spiked portion.
    const invulnH = createCollisionHarness();
    invulnH.resolve(
      {
        ...basePlayer,
        x: spikeLeft - playerBounds.width + 6,
        invulnerable: true,
      },
      [spikedRight],
      [],
    );
    expect(invulnH.outcomes).toEqual(["land:40"]);

    // Right-edge graze on a left-offset spike patch stays safe within hitboxInsetPx.
    const spikedLeft: Platform = {
      ...spikedRight,
      id: 41,
      spikes: { offsetX: 0, width: platformSpikeConfig.widthPx },
    };
    const leftSpikeRightEdge =
      spikedLeft.x +
      platformSpikeConfig.widthPx -
      platformSpikeConfig.hitboxInsetPx;
    const rightGrazeH = createCollisionHarness();
    rightGrazeH.resolve(
      { ...basePlayer, x: leftSpikeRightEdge },
      [spikedLeft],
      [],
    );
    expect(rightGrazeH.outcomes).toEqual(["land:41"]);

    // Rescue placement avoids right-side and left-side surface spikes completely.
    const rescueRight = findRescuePosition({
      playerX: spikedRight.x + spikedRight.width - playerBounds.width,
      playerFeetY: 360,
      platforms: [spikedRight],
      enemies: [],
      cameraTop: 0,
      cameraBottom: viewport.height,
    });
    expect(rescueRight.x + playerBounds.width).toBeLessThanOrEqual(
      spikedRight.x + (spikedRight.spikes?.offsetX ?? 0),
    );

    const rescueLeft = findRescuePosition({
      playerX: spikedLeft.x,
      playerFeetY: 360,
      platforms: [spikedLeft],
      enemies: [],
      cameraTop: 0,
      cameraBottom: viewport.height,
    });
    expect(rescueLeft.x).toBeGreaterThanOrEqual(
      spikedLeft.x + (spikedLeft.spikes?.width ?? 0),
    );

    // Rescue with a single enemy on a spiked ledge uses safeSpan midpoint (picks right side here).
    const rescueWithEnemy = findRescuePosition({
      playerX: 124,
      playerFeetY: 360,
      platforms: [spikedLeft],
      enemies: [
        {
          id: 99,
          x: 135,
          y: 400 - enemyBounds.height,
          width: enemyBounds.width,
          height: enemyBounds.height,
          vx: 0,
          minX: 100,
          maxX: 196,
          kind: "patrol",
        },
      ],
      cameraTop: 0,
      cameraBottom: viewport.height,
    });
    expect(rescueWithEnemy.x).toBe(196 - playerBounds.width);
  });
});
