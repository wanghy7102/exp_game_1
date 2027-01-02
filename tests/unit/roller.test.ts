import { describe, expect, it } from "vitest";
import {
  fixedStepSeconds,
  playableMaxX,
  playableMinX,
  rollerConfig,
  startBaselineY,
  viewport,
} from "../../src/config";
import { EnemyManager } from "../../src/entities/EnemyManager";
import { EventLoop } from "../../src/events/EventLoop";
import type {
  DeathReason,
  Enemy,
  Events,
  Platform,
} from "../../src/events/types";
import { CollisionResolver } from "../../src/game/CollisionResolver";
import { syncEnemiesWithDrops } from "../../src/rendering/DrawBoss";
import {
  classifyEnemyContact,
  resolveEnemyCollisions,
} from "../../src/utils/enemyCollisions";
import {
  createRollerEnemy,
  hasVisibleFullWidthPlatform,
  nextRollerCooldown,
  stepRollerEnemy,
} from "../../src/utils/rollerMotion";

const baseRoller: Enemy = {
  id: 90,
  x: 120,
  y: 200,
  width: rollerConfig.width,
  height: rollerConfig.height,
  vx: rollerConfig.speedPxPerSec,
  vy: 0,
  rollAngle: 0,
  minX: playableMinX,
  maxX: playableMaxX,
  kind: "roller",
};

describe("rolling spiked enemy physics & contacts", () => {
  it("classifies top, underneath, and side contacts with a roller as hurt", () => {
    expect(classifyEnemyContact(320, 140, 176, baseRoller)).toBe("hurt");
    expect(
      classifyEnemyContact(
        -320,
        baseRoller.y + baseRoller.height + 2,
        baseRoller.y + baseRoller.height + 38,
        baseRoller,
      ),
    ).toBe("hurt");
    expect(classifyEnemyContact(0, 200, 236, baseRoller)).toBe("hurt");
  });

  it("rolls across normal, bouncy (no bounce), dangerous, and spiked platforms and drops off ledges", () => {
    const platforms: Platform[] = [
      { id: 1, x: 100, y: 228, width: 80, height: 14, kind: "normal" },
      { id: 2, x: 180, y: 228, width: 80, height: 14, kind: "bouncy" },
      { id: 3, x: 260, y: 228, width: 80, height: 14, kind: "dangerous" },
      {
        id: 4,
        x: 340,
        y: 228,
        width: 80,
        height: 14,
        kind: "normal",
        spikes: { offsetX: 0, width: 24 },
      },
    ];
    let roller = { ...baseRoller, x: 110, y: 228 - baseRoller.height };
    let sawBouncy = false;
    let sawDangerous = false;
    let sawSpiked = false;
    let droppedOff = false;

    for (let i = 0; i < 260; i++) {
      roller = stepRollerEnemy(roller, platforms);
      if (roller.x >= 180 && roller.x < 260 && roller.y === 200) {
        sawBouncy = true;
        expect(roller.vy).toBe(0);
      }
      if (roller.x >= 260 && roller.x < 340 && roller.y === 200) {
        sawDangerous = true;
        expect(roller.vy).toBe(0);
      }
      if (roller.x >= 340 && roller.x < 400 && roller.y === 200) {
        sawSpiked = true;
        expect(roller.vy).toBe(0);
      }
      if (roller.x > 420 && roller.y > 200) {
        droppedOff = true;
        break;
      }
    }
    expect(sawBouncy).toBe(true);
    expect(sawDangerous).toBe(true);
    expect(sawSpiked).toBe(true);
    expect(droppedOff).toBe(true);
    expect(roller.rollAngle).toBeGreaterThan(0);
  });

  it("rebounds cleanly off solid tower walls and catches platforms at max fall speed", () => {
    const leftHit = stepRollerEnemy(
      { ...baseRoller, x: playableMinX + 1, vx: -rollerConfig.speedPxPerSec },
      [],
    );
    expect(leftHit.x).toBe(playableMinX);
    expect(leftHit.vx).toBe(rollerConfig.speedPxPerSec);

    const rightHit = stepRollerEnemy(
      {
        ...baseRoller,
        x: playableMaxX - rollerConfig.width - 1,
        vx: rollerConfig.speedPxPerSec,
      },
      [],
    );
    expect(rightHit.x).toBe(playableMaxX - rollerConfig.width);
    expect(rightHit.vx).toBe(-rollerConfig.speedPxPerSec);

    // At terminal fall speed (5.0 px/tick < 8 px landingTolerancePx), landing catches cleanly.
    const ledge: Platform = {
      id: 1,
      x: 100,
      y: 230,
      width: 120,
      height: 14,
      kind: "normal",
    };
    const falling = stepRollerEnemy(
      {
        ...baseRoller,
        x: 140,
        y: 230 - baseRoller.height - 2,
        vy: rollerConfig.maxFallSpeedPxPerSec,
      },
      [ledge],
    );
    expect(falling.y).toBe(ledge.y - baseRoller.height);
    expect(falling.vy).toBe(0);
  });

  it("rotates wheel angle according to horizontal velocity and leaves patrols unaffected", () => {
    const leftRoll = stepRollerEnemy(
      { ...baseRoller, vx: -rollerConfig.speedPxPerSec, rollAngle: 0 },
      [],
    );
    const expectedDelta =
      ((-rollerConfig.speedPxPerSec * fixedStepSeconds) /
        (baseRoller.width / 2)) *
      rollerConfig.spinScale;
    expect(leftRoll.rollAngle).toBeCloseTo(expectedDelta, 6);
    expect(Math.abs(leftRoll.rollAngle ?? 0)).toBeLessThan(
      (rollerConfig.speedPxPerSec * fixedStepSeconds) / (baseRoller.width / 2),
    );

    const patrol: Enemy = {
      id: 1,
      x: 120,
      y: 204,
      width: 28,
      height: 24,
      vx: 75,
      minX: 100,
      maxX: 220,
      kind: "patrol",
    };
    const resolved = resolveEnemyCollisions([patrol, baseRoller]);
    expect(resolved[0]).toBe(patrol);
    expect(resolved[1]).toBe(baseRoller);
  });

  it("detects visible full-width decks and bounds cooldowns", () => {
    const fullDeck: Platform = {
      id: 10,
      x: playableMinX,
      y: 200,
      width: playableMaxX - playableMinX,
      height: 14,
      kind: "normal",
    };
    expect(hasVisibleFullWidthPlatform([fullDeck], 0, viewport.height)).toBe(
      true,
    );
    expect(
      hasVisibleFullWidthPlatform([fullDeck], 250, 250 + viewport.height),
    ).toBe(false);
    expect(nextRollerCooldown(() => 0)).toBe(
      rollerConfig.minSpawnIntervalTicks,
    );
    expect(nextRollerCooldown(() => 0.9999)).toBe(
      rollerConfig.maxSpawnIntervalTicks,
    );
    const spawned = createRollerEnemy(1, -200, () => 0.5);
    expect(spawned.y).toBe(-200 - rollerConfig.spawnAboveTopPx);
    expect(spawned.x).toBeGreaterThanOrEqual(
      playableMinX + rollerConfig.spawnEdgeInsetPx,
    );
    expect(spawned.x + spawned.width).toBeLessThanOrEqual(
      playableMaxX - rollerConfig.spawnEdgeInsetPx,
    );
  });
});

describe("EnemyManager + CollisionResolver roller lifecycle", () => {
  const setup = () => {
    const loop = new EventLoop<Events>();
    let enemies: readonly Enemy[] = [];
    let deathReason: DeathReason | undefined;
    let stomps = 0;
    let rescued = 0;
    new EnemyManager().connect(loop);
    new CollisionResolver().connect(loop);
    loop.on("enemiesSnapshot", (e) => {
      enemies = e.enemies;
    });
    loop.on("playerDied", ({ reason }) => {
      deathReason = reason;
    });
    loop.on("enemyStomped", () => {
      stomps++;
    });
    loop.on("playerRescued", () => {
      rescued++;
    });
    return {
      loop,
      getEnemies: () => enemies,
      getDeathReason: () => deathReason,
      getStomps: () => stomps,
      getRescued: () => rescued,
    };
  };

  it("spawns deterministically in Climb after unlockBlock and delay, then culls below screen", () => {
    const runSpawnTrace = (seed: number) => {
      const env = setup();
      env.loop.emit({ type: "restart", seed, mode: "climb" });
      env.loop.emit({ type: "enemiesReset", enemies: [] });
      env.loop.emit({ type: "platformsReset", platforms: [] });
      // Must stay inactive strictly below unlockBlock.
      env.loop.emit({
        type: "scoreUpdated",
        score: rollerConfig.unlockBlock - 1,
      });
      env.loop.emit({ type: "cameraUpdated", top: -500, bottom: 140 });
      for (let i = 0; i < rollerConfig.initialSpawnDelayTicks + 20; i++) {
        env.loop.emit({ type: "spawn" });
      }
      expect(env.getEnemies().some((e) => e.kind === "roller")).toBe(false);

      // Unlock at exact unlockBlock; spawns only on tick initialSpawnDelayTicks.
      env.loop.emit({ type: "scoreUpdated", score: rollerConfig.unlockBlock });
      for (let i = 0; i < rollerConfig.initialSpawnDelayTicks - 1; i++) {
        env.loop.emit({ type: "spawn" });
      }
      expect(env.getEnemies().some((e) => e.kind === "roller")).toBe(false);
      env.loop.emit({ type: "spawn" });
      const firstSpawn = env.getEnemies().find((e) => e.kind === "roller");
      expect(firstSpawn).toBeDefined();

      // Exact maxActive = 1 cap while the active roller stays above cameraBottom.
      for (let i = 0; i < rollerConfig.maxSpawnIntervalTicks + 20; i++) {
        env.loop.emit({ type: "spawn" });
      }
      expect(env.getEnemies().filter((e) => e.kind === "roller")).toHaveLength(
        1,
      );

      let culled = false;
      for (let i = 0; i < 240; i++) {
        env.loop.emit({ type: "move" });
        env.loop.emit({ type: "spawn" });
        if (!env.getEnemies().some((e) => e.id === firstSpawn?.id)) {
          culled = true;
          break;
        }
      }
      expect(culled).toBe(true);
      return firstSpawn;
    };

    const a = runSpawnTrace(42);
    const b = runSpawnTrace(42);
    expect(b).toEqual(a);
  });

  it("ignores synthetic stomps on rollers, skips drop sync, and lets roller hurt beat patrol stomp", () => {
    const env = setup();
    env.loop.emit({ type: "restart", seed: 1, mode: "climb" });
    const roller: Enemy = { ...baseRoller, id: 77, x: 200, y: 300 };
    const patrol: Enemy = {
      id: 78,
      x: 200,
      y: 300,
      width: 28,
      height: 24,
      vx: 75,
      minX: 160,
      maxX: 280,
      kind: "patrol",
    };
    env.loop.emit({ type: "enemiesAdded", enemies: [roller, patrol] });
    env.loop.emit({
      type: "enemyStomped",
      enemyId: roller.id,
      enemyTop: roller.y,
      enemyKind: "roller",
    });
    env.loop.emit({ type: "spawn" });
    expect(env.getEnemies().some((e) => e.id === roller.id)).toBe(true);
    const stompsBeforeCollide = env.getStomps();

    // Same-tick patrol stomp + roller overlap resolves to fatal enemy contact.
    env.loop.emit({
      type: "playerMoved",
      x: 200,
      y: 270,
      prevY: 250,
      vx: 0,
      vy: 300,
      width: 28,
      height: 36,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
      invulnerable: false,
      extraLives: 0,
    });
    env.loop.emitPhases({ type: "collide" }, { type: "resolve" });
    expect(env.getDeathReason()).toBe("enemy");
    expect(env.getStomps()).toBe(stompsBeforeCollide);

    // Host drop offset must not shift rollers vertically.
    const hostDeck: Platform = {
      id: 5,
      x: 100,
      y: 300 + roller.height,
      width: 200,
      height: 14,
      kind: "normal",
    };
    const synced = syncEnemiesWithDrops([roller], [hostDeck], () => 24);
    expect(synced[0]?.y).toBe(roller.y);
  });

  it("never spawns in Boss Rush, fixtures, active boss waves, or when a full-width deck is visible", () => {
    for (const mode of ["bossRush"] as const) {
      const env = setup();
      env.loop.emit({ type: "restart", seed: 1, mode });
      env.loop.emit({ type: "scoreUpdated", score: 50 });
      for (let i = 0; i < 400; i++) env.loop.emit({ type: "spawn" });
      expect(env.getEnemies().some((e) => e.kind === "roller")).toBe(false);
    }

    const fixEnv = setup();
    fixEnv.loop.emit({ type: "restart", seed: 1, fixture: "stomp" });
    fixEnv.loop.emit({ type: "scoreUpdated", score: 50 });
    for (let i = 0; i < 400; i++) fixEnv.loop.emit({ type: "spawn" });
    expect(fixEnv.getEnemies().some((e) => e.kind === "roller")).toBe(false);

    const bossEnv = setup();
    bossEnv.loop.emit({ type: "restart", seed: 1, mode: "climb" });
    bossEnv.loop.emit({
      type: "enemiesReset",
      enemies: [{ ...baseRoller, id: 1, kind: "bossBig", bossTier: 100 }],
    });
    bossEnv.loop.emit({ type: "scoreUpdated", score: 100 });
    for (let i = 0; i < 400; i++) bossEnv.loop.emit({ type: "spawn" });
    expect(bossEnv.getEnemies().some((e) => e.kind === "roller")).toBe(false);

    const deckEnv = setup();
    deckEnv.loop.emit({ type: "restart", seed: 1, mode: "climb" });
    deckEnv.loop.emit({ type: "enemiesReset", enemies: [] });
    deckEnv.loop.emit({
      type: "platformsReset",
      platforms: [
        {
          id: 1,
          x: playableMinX,
          y: 120,
          width: playableMaxX - playableMinX,
          height: 14,
          kind: "normal",
        },
      ],
    });
    deckEnv.loop.emit({ type: "scoreUpdated", score: 100 });
    for (let i = 0; i < 400; i++) deckEnv.loop.emit({ type: "spawn" });
    expect(deckEnv.getEnemies().some((e) => e.kind === "roller")).toBe(false);
  });

  it("hurts player descending onto a roller with zero stomps, and rescues with an extra life", () => {
    const fatal = setup();
    fatal.loop.emit({ type: "restart", seed: 1, mode: "climb" });
    fatal.loop.emit({
      type: "enemiesAdded",
      enemies: [{ ...baseRoller, x: 200, y: 300 }],
    });
    fatal.loop.emit({
      type: "playerMoved",
      x: 200,
      y: 270,
      prevY: 250,
      vx: 0,
      vy: 300,
      width: 28,
      height: 36,
      hasClimbed: true,
      alive: true,
      fastFalling: true,
      invulnerable: false,
      extraLives: 0,
    });
    fatal.loop.emitPhases({ type: "collide" }, { type: "resolve" });
    expect(fatal.getDeathReason()).toBe("enemy");
    expect(fatal.getStomps()).toBe(0);

    const rescue = setup();
    rescue.loop.emit({ type: "restart", seed: 1, mode: "climb" });
    rescue.loop.emit({
      type: "platformsSnapshot",
      platforms: [
        {
          id: 1,
          x: playableMinX,
          y: startBaselineY,
          width: playableMaxX - playableMinX,
          height: 14,
          kind: "normal",
        },
      ],
    });
    rescue.loop.emit({
      type: "enemiesAdded",
      enemies: [{ ...baseRoller, x: 200, y: 300 }],
    });
    rescue.loop.emit({
      type: "playerMoved",
      x: 200,
      y: 270,
      prevY: 250,
      vx: 0,
      vy: 300,
      width: 28,
      height: 36,
      hasClimbed: true,
      alive: true,
      fastFalling: false,
      invulnerable: false,
      extraLives: 1,
    });
    rescue.loop.emitPhases({ type: "collide" }, { type: "resolve" });
    expect(rescue.getDeathReason()).toBeUndefined();
    expect(rescue.getRescued()).toBe(1);
    expect(rescue.getStomps()).toBe(0);
  });
});
