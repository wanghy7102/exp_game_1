import { expect, it } from "vitest";
import { EventLoop } from "../../src/events/EventLoop";
import type { Events, InputSnapshot, Platform } from "../../src/events/types";
import { connectClimberWorld } from "../../src/game/ClimberWorld";
import { play, summarize, type Trial, type World } from "../helpers/pilot";

interface ClimberSnapshot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly grounded: boolean;
  readonly score: number;
  readonly platforms: readonly Platform[];
}

const idle: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  fastFall: false,
};

/** Create a headless climber world driven purely by InputSnapshot commands. */
function createClimberWorld(
  seed: number,
): World<ClimberSnapshot, InputSnapshot> {
  const loop = new EventLoop<Events>();
  let nextInput: InputSnapshot = idle;
  let score = 0;
  let died = false;
  let player: Events["renderPlayer"] | undefined;
  let platforms: readonly Platform[] = [];

  const offWorld = connectClimberWorld(loop);
  const offHooks = [
    loop.on("input", () => loop.emit({ type: "inputState", ...nextInput })),
    loop.on("scoreUpdated", (e) => {
      score = e.score;
    }),
    loop.on("playerDied", () => {
      died = true;
    }),
    loop.on("renderPlayer", (e) => {
      player = e;
    }),
    loop.on("renderPlatforms", (e) => {
      platforms = e.platforms;
    }),
  ];

  loop.emit({ type: "restart", seed });
  loop.emitPhases({ type: "render" });

  return {
    snapshot: () => ({
      x: player?.x ?? 0,
      y: player?.y ?? 0,
      width: player?.width ?? 28,
      height: player?.height ?? 36,
      grounded: player?.grounded ?? false,
      score,
      platforms,
    }),
    step: (commands) => {
      nextInput = commands[0] ?? idle;
      loop.emit({ type: "advance" });
      loop.emitPhases({ type: "render" });
    },
    outcome: () => {
      if (died) return "loss";
      return score >= 3 ? "victory" : undefined;
    },
    metrics: () => ({ score }),
    dispose: () => {
      for (const off of offHooks) off();
      offWorld();
    },
  };
}

/** Simple normal-play climber strategy targeting the next higher platform. */
function climbStrategy(
  state: Readonly<ClimberSnapshot>,
): readonly InputSnapshot[] {
  const feetY = state.y + state.height;
  const above = state.platforms
    .filter((p) => p.y < feetY - 8)
    .sort((a, b) => b.y - a.y);
  const target = above[0];
  if (!target)
    return [{ ...idle, jumpHeld: true, jumpPressed: state.grounded }];
  const playerCenter = state.x + state.width / 2;
  const targetCenter = target.x + target.width / 2;
  return [
    {
      left: playerCenter > targetCenter + 10,
      right: playerCenter < targetCenter - 10,
      jumpHeld: true,
      jumpPressed: state.grounded,
      fastFall: false,
    },
  ];
}

const baseTrial: Trial = {
  mode: "normal",
  profile: "average",
  seed: 101,
  maxTicks: 480,
  tickRate: 60,
  modifications: [],
};

it("replays deterministic normal-play climbs reaching score >= 3", () => {
  const first = play(baseTrial, createClimberWorld, climbStrategy);
  const replay = play(baseTrial, createClimberWorld, climbStrategy);
  expect(first.outcome).toBe("victory");
  expect(first.metrics.score).toBeGreaterThanOrEqual(3);
  expect(replay).toEqual(first);
});

it("keeps passive losses and rehearsals separated in summary metrics", () => {
  const normal = play(baseTrial, createClimberWorld, climbStrategy);
  const rehearsal = play(
    { ...baseTrial, mode: "rehearsal", modifications: ["fixture layout"] },
    createClimberWorld,
    climbStrategy,
  );
  expect(summarize([normal, rehearsal], "average")).toEqual({
    runs: 1,
    wins: 1,
    timeouts: 0,
    completion: 1,
    meanWinSeconds: normal.seconds,
  });
  expect(() =>
    play(
      { ...baseTrial, modifications: ["extra lives"] },
      createClimberWorld,
      climbStrategy,
    ),
  ).toThrow();
});
