import { describe, expect, it } from "vitest";
import {
  extraLifeIntervalBlocks,
  playerBounds,
  ticksPerSecond,
} from "../../src/config";
import { EventLoop } from "../../src/events/EventLoop";
import type {
  DeathReason,
  Enemy,
  Events,
  FixtureMode,
  InputSnapshot,
  Platform,
} from "../../src/events/types";
import { connectClimberWorld } from "../../src/game/ClimberWorld";
import {
  play,
  summarize,
  type Profile,
  type Trial,
  type World,
} from "../helpers/pilot";

interface ClimberSnapshot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly vy: number;
  readonly grounded: boolean;
  readonly score: number;
  readonly platforms: readonly Platform[];
  readonly enemies: readonly Enemy[];
}

const idle: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  fastFall: false,
};

const targetWinScore = extraLifeIntervalBlocks;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** Create a headless climber world driven purely by InputSnapshot commands. */
function createClimberWorld(
  seed: number,
  fixture?: FixtureMode,
): World<ClimberSnapshot, InputSnapshot> {
  const loop = new EventLoop<Events>();
  let nextInput: InputSnapshot = idle;
  let score = 0;
  let bounces = 0;
  let stomps = 0;
  let deathReason: DeathReason | undefined;
  let player: Events["renderPlayer"] | undefined;
  let platforms: readonly Platform[] = [];
  let enemies: readonly Enemy[] = [];

  const offWorld = connectClimberWorld(loop);
  const offHooks = [
    loop.on("input", () => loop.emit({ type: "inputState", ...nextInput })),
    loop.on("scoreUpdated", (e) => {
      score = e.score;
    }),
    loop.on("playerBounced", () => {
      bounces++;
    }),
    loop.on("enemyStomped", () => {
      stomps++;
    }),
    loop.on("playerDied", ({ reason }) => {
      deathReason = reason;
    }),
    loop.on("renderPlayer", (e) => {
      player = e;
    }),
    loop.on("renderPlatforms", (e) => {
      platforms = e.platforms;
    }),
    loop.on("renderEnemies", (e) => {
      enemies = e.enemies;
    }),
  ];

  loop.emit({ type: "restart", seed, fixture });
  loop.emitPhases({ type: "render" });

  return {
    snapshot: () => ({
      x: player?.x ?? 0,
      y: player?.y ?? 0,
      width: player?.width ?? playerBounds.width,
      height: player?.height ?? playerBounds.height,
      vy: player?.vy ?? 0,
      grounded: player?.grounded ?? false,
      score,
      platforms,
      enemies,
    }),
    step: (commands) => {
      nextInput = commands[0] ?? idle;
      loop.emit({ type: "advance" });
      loop.emitPhases({ type: "render" });
    },
    outcome: () => {
      if (deathReason) return "loss";
      return score >= targetWinScore ? "victory" : undefined;
    },
    metrics: () => ({
      score,
      bounces,
      stomps,
      diedFall: deathReason === "fall" ? 1 : 0,
      diedSpike: deathReason === "spike" ? 1 : 0,
      diedEnemy: deathReason === "enemy" ? 1 : 0,
    }),
    dispose: () => {
      for (const off of offHooks) off();
      offWorld();
    },
  };
}

/** Pick the nearest safe platform above feet (avoiding Dangerous platforms). */
function pickSafeTarget(
  state: Readonly<ClimberSnapshot>,
  preferBouncy: boolean,
): Platform | undefined {
  const feetY = state.y + state.height;
  const candidates = state.platforms.filter(
    (p) => p.kind !== "dangerous" && p.y < feetY - 8,
  );
  if (candidates.length === 0) return undefined;
  const highestRow = Math.max(...candidates.map((p) => p.y));
  const row = candidates.filter((p) => Math.abs(p.y - highestRow) <= 12);
  if (preferBouncy) {
    const bouncy = row.find((p) => p.kind === "bouncy");
    if (bouncy) return bouncy;
  }
  const center = state.x + state.width / 2;
  return row.sort(
    (a, b) =>
      Math.abs(a.x + a.width / 2 - center) -
      Math.abs(b.x + b.width / 2 - center),
  )[0];
}

/** Model five reproducible player policies using legal inputs only. */
function choosePolicy(
  state: Readonly<ClimberSnapshot>,
  tick: number,
  profile: Profile,
  random: () => number,
): readonly InputSnapshot[] {
  if (profile === "passive") return [];
  // Recovery player deliberately stalls early (60 ticks) then climbs normally.
  if (profile === "recovery" && tick < 60) return [];
  // Beginner steers every tick and drops input with p=0.25 every 12th tick (~2.1%/tick);
  // average skips input with p=0.04 on any tick.
  if (profile === "beginner" && tick % 12 === 0 && random() < 0.25) return [];
  if (profile === "average" && random() < 0.04) return [];

  const target = pickSafeTarget(state, profile === "expert");
  if (!target)
    return [{ ...idle, jumpHeld: true, jumpPressed: state.grounded }];

  const playerCenter = state.x + state.width / 2;
  // On full-width boss decks, aim for the open side opposite the patrolling boss.
  const targetEnemy =
    profile === "expert"
      ? state.enemies.find((e) => e.y + e.height === target.y)
      : undefined;
  const targetCenter =
    targetEnemy && target.width > 200
      ? targetEnemy.x + targetEnemy.width / 2 > target.x + target.width / 2
        ? target.x + 56
        : target.x + target.width - 56
      : target.x + target.width / 2;
  const tolerance = profile === "expert" ? 4 : profile === "beginner" ? 18 : 10;
  // Expert steers around overhead Dangerous platforms and patrol enemies when ascending.
  const danger =
    profile === "expert" && state.vy < 0
      ? state.platforms.find(
          (p) =>
            p.kind === "dangerous" &&
            p.y < state.y &&
            state.y - p.y < 72 &&
            state.x + state.width > p.x - 4 &&
            state.x < p.x + p.width + 4,
        )
      : undefined;
  const overheadEnemy =
    profile === "expert" && state.vy < 0
      ? state.enemies.find(
          (e) =>
            e.y + e.height <= state.y + 8 &&
            state.y - (e.y + e.height) < 76 &&
            state.x + state.width > e.x - 10 &&
            state.x < e.x + e.width + 10,
        )
      : undefined;
  const steer = danger
    ? danger.x + danger.width / 2 > playerCenter
      ? { left: true, right: false }
      : { left: false, right: true }
    : overheadEnemy
      ? overheadEnemy.x + overheadEnemy.width / 2 > playerCenter
        ? { left: true, right: false }
        : { left: false, right: true }
      : {
          left: playerCenter > targetCenter + tolerance,
          right: playerCenter < targetCenter - tolerance,
        };
  const bossOverhead =
    profile === "expert" &&
    state.grounded &&
    state.enemies.some(
      (e) =>
        e.y + e.height < state.y &&
        state.y - (e.y + e.height) < 120 &&
        state.x + state.width > e.x - 24 &&
        state.x < e.x + e.width + 24,
    );
  return [
    {
      ...steer,
      jumpHeld: !bossOverhead,
      jumpPressed: state.grounded && !bossOverhead,
      fastFall: false,
    },
  ];
}

describe("Automated normal-play policies (M7/M8)", () => {
  it("replays identical deterministic results for expert on seed 1", () => {
    const trial: Trial = {
      mode: "normal",
      profile: "expert",
      seed: 1,
      maxTicks: 1800,
      tickRate: ticksPerSecond,
      modifications: [],
    };
    const first = play(trial, (s) => createClimberWorld(s), choosePolicy);
    const second = play(trial, (s) => createClimberWorld(s), choosePolicy);
    expect(second).toEqual(first);
  }, 5_000);

  it("evaluates passive, beginner, average, expert, and recovery across 10 seeds", () => {
    const profiles: readonly Profile[] = [
      "passive",
      "beginner",
      "average",
      "expert",
      "recovery",
    ];
    const allResults = profiles.flatMap((profile) =>
      seeds.map((seed) =>
        play(
          {
            mode: "normal",
            profile,
            seed,
            maxTicks: 1800,
            tickRate: ticksPerSecond,
            modifications: [],
          },
          (s) => createClimberWorld(s),
          choosePolicy,
        ),
      ),
    );
    const passiveSummary = summarize(allResults, "passive");
    const expertSummary = summarize(allResults, "expert");
    expect(passiveSummary.wins).toBe(0);
    expect(passiveSummary.runs).toBe(10);
    expect(expertSummary.runs).toBe(10);
    expect(expertSummary.completion).toBeGreaterThanOrEqual(0.5);

    const passiveScores = allResults
      .filter((r) => r.profile === "passive")
      .map((r) => r.metrics.score ?? 0);
    expect(Math.max(...passiveScores)).toBe(0);
  }, 15_000);

  it("keeps assisted fixture rehearsals strictly separated from normal summaries", () => {
    const normal = play(
      {
        mode: "normal",
        profile: "average",
        seed: 7,
        maxTicks: 600,
        tickRate: 60,
        modifications: [],
      },
      (s) => createClimberWorld(s),
      choosePolicy,
    );
    const rehearsal = play(
      {
        mode: "rehearsal",
        profile: "average",
        seed: 7,
        maxTicks: 120,
        tickRate: 60,
        modifications: ["bouncy fixture layout"],
      },
      (s) => createClimberWorld(s, "bouncy"),
      () => [{ ...idle, jumpHeld: true, jumpPressed: true }],
    );
    expect(rehearsal.metrics.bounces).toBeGreaterThanOrEqual(1);
    expect(summarize([normal, rehearsal], "average").runs).toBe(1);
    expect(() =>
      play(
        {
          mode: "normal",
          profile: "average",
          seed: 7,
          maxTicks: 120,
          tickRate: 60,
          modifications: ["extra lives"],
        },
        (s) => createClimberWorld(s),
        choosePolicy,
      ),
    ).toThrow();
  }, 5_000);
});
