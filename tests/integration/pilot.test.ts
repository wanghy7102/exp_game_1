import { it, expect } from "vitest";
import { play, summarize, type Trial, type World } from "../helpers/pilot";
import { EventLoop } from "../../src/events/EventLoop";
import type { Events } from "../../src/events/types";
import { Marker } from "../../src/entities/Marker";
import { scheduleTicks } from "../../src/game/TickScheduler";
import { combineUnsubscribes } from "../../src/events/EventLoop";
/** Use the marker reaching x=20 as a test target only. */
function calibration(): World<number, never> {
  const loop = new EventLoop<Events>();
  let position = 0;
  const dispose = combineUnsubscribes([
    scheduleTicks(loop),
    new Marker().connect(loop),
    loop.on("marker", (e) => {
      position = e.x;
    }),
  ]);
  return {
    snapshot: () => position,
    step: () => {
      loop.emit({ type: "advance" });
      loop.emitPhases({ type: "render" });
    },
    metrics: () => ({ position }),
    outcome: () => (position >= 20 ? "victory" : undefined),
    dispose,
  };
}
const trial: Trial = {
  mode: "normal",
  profile: "passive",
  seed: 17,
  maxTicks: 30,
  tickRate: 60,
  modifications: [],
};
it("measures simulation ticks and excludes assisted outcomes", () => {
  const normal = play(trial, calibration, () => []);
  expect(normal.metrics.position).toBe(20);
  const short = play({ ...trial, maxTicks: 5 }, calibration, () => []);
  const rehearsal = play(
    { ...trial, mode: "rehearsal", modifications: ["test target"] },
    calibration,
    () => [],
  );
  expect(summarize([normal, short, rehearsal], "passive")).toEqual({
    runs: 2,
    wins: 1,
    timeouts: 1,
    completion: 0.5,
    meanWinSeconds: 1 / 3,
  });
  expect(() =>
    play({ ...trial, modifications: ["extra lives"] }, calibration, () => []),
  ).toThrow();
});
it("replays seeded player decisions through commands and cleans up on timeout", () => {
  let disposed = 0;
  const run = () =>
    play(
      { ...trial, profile: "average" },
      (): World<number, number> => {
        let distance = 0;
        return {
          snapshot: () => distance,
          step: (commands) => {
            distance += commands[0] ?? 0;
          },
          metrics: () => ({ distance }),
          outcome: () => undefined,
          dispose: () => {
            disposed++;
          },
        };
      },
      (_, tick, profile, random) =>
        profile === "average" && tick % 2 === 0 ? [random() > 0.5 ? 1 : 2] : [],
    );
  const first = run();
  expect(first.metrics.distance).toBeGreaterThan(0);
  expect(run()).toEqual(first);
  expect(disposed).toBe(2);
});
