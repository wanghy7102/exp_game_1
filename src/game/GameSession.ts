import { ticksPerSecond } from "../config";
import type { EventLoop } from "../events/EventLoop";
import type { Events } from "../events/types";
const millisecondsPerSecond = 1000;
const maxCatchUpMs = 100;

export class GameSession {
  private tickCredit = 0;
  /** Bind the frame clock to the session's event router. */
  constructor(private readonly loop: EventLoop<Events>) {}
  /** Discard any accumulated sub-tick time when starting or restarting a run. */
  reset() {
    this.tickCredit = 0;
  }
  /** Accumulate thousandths of ticks to avoid repeatedly subtracting fractional milliseconds. */
  frame(deltaMs: number) {
    if (!Number.isFinite(deltaMs) || deltaMs < 0)
      throw new RangeError("Invalid frame duration");
    this.tickCredit += Math.min(deltaMs, maxCatchUpMs) * ticksPerSecond;
    while (this.tickCredit >= millisecondsPerSecond) {
      this.tickCredit -= millisecondsPerSecond;
      this.loop.emit({ type: "advance" });
    }
    this.loop.emitPhases({ type: "render" });
  }
}
