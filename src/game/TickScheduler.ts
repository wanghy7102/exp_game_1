import type { EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";

/**
 * Queue ordered simulation phases for each fixed 60 Hz advance tick.
 * Reactions queued during a phase drain synchronously before the next phase starts.
 */
export function scheduleTicks(loop: EventLoop<Events>) {
  return loop.on("advance", () =>
    loop.emitPhases(
      { type: "input" },
      { type: "move" },
      { type: "camera" },
      { type: "spawn" },
      { type: "collide" },
      { type: "resolve" },
      { type: "score" },
    ),
  );
}
