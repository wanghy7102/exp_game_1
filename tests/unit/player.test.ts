import { describe, expect, it } from "vitest";
import {
  maxPlayerX,
  minPlayerX,
  playableMaxX,
  startBaselineY,
} from "../../src/config";
import { EventLoop } from "../../src/events/EventLoop";
import type { Events, InputSnapshot } from "../../src/events/types";
import { Player } from "../../src/entities/Player";

const idle: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  fastFall: false,
};

/** Create an isolated Player harness for deterministic kinematics tests. */
function createHarness() {
  const loop = new EventLoop<Events>();
  new Player().connect(loop);
  let lastMoved: Events["playerMoved"] | undefined;
  let jumps = 0;
  loop.on("playerMoved", (event) => {
    lastMoved = event;
  });
  loop.on("playerJumped", () => {
    jumps++;
  });
  loop.emit({ type: "restart", seed: 1 });
  const step = (input: Partial<InputSnapshot> = {}) => {
    loop.emit({ type: "inputState", ...idle, ...input });
    loop.emit({ type: "move" });
    if (!lastMoved) throw new Error("Expected playerMoved snapshot");
    return lastMoved;
  };
  const landAt = (platformTop: number) => {
    loop.emit({
      type: "playerLanded",
      platformId: 0,
      platformTop,
      impactVy: 0,
    });
  };
  return { step, landAt, getJumps: () => jumps };
}

describe("Player kinematics", () => {
  it("clamps movement cleanly against both solid tower walls and cancels opposing inputs", () => {
    const h = createHarness();
    const start = h.step();
    const cancelled = h.step({ left: true, right: true });
    expect(cancelled.x).toBe(start.x);
    expect(cancelled.vx).toBe(0);

    let state = start;
    for (let i = 0; i < 180; i++) {
      state = h.step({ left: true });
      h.landAt(startBaselineY);
    }
    expect(state.x).toBe(minPlayerX);
    expect(state.vx).toBe(0);

    for (let i = 0; i < 240; i++) {
      state = h.step({ right: true });
      h.landAt(startBaselineY);
    }
    expect(state.x).toBe(maxPlayerX);
    expect(state.vx).toBe(0);
    expect(playableMaxX - state.width).toBe(maxPlayerX);
  });

  it("supports coyote time up to 6 airborne ticks and rejects jump on the 7th", () => {
    const valid = createHarness();
    // Tick 1 steps off the ledge without landing; ticks 2–7 are airborne ticks 1–6.
    for (let i = 0; i < 6; i++) valid.step();
    valid.step({ jumpHeld: true, jumpPressed: true });
    expect(valid.getJumps()).toBe(1);

    const expired = createHarness();
    // Ticks 2–8 include the 7th airborne tick where coyote time has expired.
    for (let i = 0; i < 7; i++) expired.step();
    expired.step({ jumpHeld: true, jumpPressed: true });
    expect(expired.getJumps()).toBe(0);
  });

  it("buffers a jump pressed within 6 ticks before landing and expires at 7", () => {
    const valid = createHarness();
    for (let i = 0; i < 10; i++) valid.step();
    // Tick 1 presses jump (buffer 6 -> 5); ticks 2–5 wait (5 -> 1); tick 6 lands & fires.
    valid.step({ jumpHeld: true, jumpPressed: true });
    for (let i = 0; i < 4; i++) valid.step({ jumpHeld: true });
    valid.landAt(startBaselineY);
    const jumped = valid.step({ jumpHeld: true });
    expect(valid.getJumps()).toBe(1);
    expect(jumped.vy).toBeLessThan(0);

    const expired = createHarness();
    for (let i = 0; i < 10; i++) expired.step();
    // Tick 1 presses jump; ticks 2–6 wait (buffer 5 -> 0); tick 7 lands after expiry.
    expired.step({ jumpHeld: true, jumpPressed: true });
    for (let i = 0; i < 5; i++) expired.step({ jumpHeld: true });
    expired.landAt(startBaselineY);
    expired.step({ jumpHeld: true });
    expect(expired.getJumps()).toBe(0);
  });

  it("preserves upward velocity when touching a solid tower wall mid-jump", () => {
    const h = createHarness();
    for (let i = 0; i < 150; i++) {
      h.step({ left: true });
      h.landAt(startBaselineY);
    }
    const launch = h.step({ left: true, jumpHeld: true, jumpPressed: true });
    expect(launch.x).toBe(minPlayerX);
    expect(launch.vx).toBe(0);
    expect(launch.vy).toBeLessThan(0);
  });

  it("produces a lower apex on early jump release than a full hold", () => {
    const full = createHarness();
    let fullMinY = startBaselineY;
    for (let i = 0; i < 45; i++) {
      const s = full.step({ jumpHeld: true, jumpPressed: i === 0 });
      fullMinY = Math.min(fullMinY, s.y);
    }

    const short = createHarness();
    let shortMinY = startBaselineY;
    for (let i = 0; i < 45; i++) {
      const s = short.step({ jumpHeld: i < 4, jumpPressed: i === 0 });
      shortMinY = Math.min(shortMinY, s.y);
    }

    expect(fullMinY).toBeLessThan(shortMinY);
    expect(startBaselineY - fullMinY).toBeGreaterThan(100);
  });

  it("accelerates downward faster and clamps terminal speed on fastFall", () => {
    const run = (fastFall: boolean, fallTicks: number) => {
      const h = createHarness();
      let state = h.step({ jumpHeld: true, jumpPressed: true });
      while (state.vy < 0) state = h.step({ jumpHeld: true });
      for (let i = 0; i < fallTicks; i++) state = h.step({ fastFall });
      return state;
    };
    const normal = run(false, 12);
    const fast = run(true, 12);
    expect(normal.fastFalling).toBe(false);
    expect(fast.fastFalling).toBe(true);
    expect(fast.vy).toBeGreaterThan(normal.vy);
    expect(fast.y).toBeGreaterThan(normal.y);

    const groundedFast = createHarness().step({ fastFall: true });
    expect(groundedFast.fastFalling).toBe(false);

    const terminal = run(true, 120);
    expect(terminal.vy).toBe(1260);
  });
});
