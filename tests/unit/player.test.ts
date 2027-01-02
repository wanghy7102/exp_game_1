import { describe, expect, it } from "vitest";
import {
  bossBounceConfig,
  fixedStepSeconds,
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
  const stompBoss = (enemyTop: number, bounceVx: number, bounceVy: number) => {
    loop.emit({
      type: "enemyStomped",
      enemyId: 42,
      enemyTop,
      enemyKind: "bossBig",
      fastFalling: false,
      bounceVx,
      bounceVy,
    });
  };
  const hitFromBelow = (enemyTop: number) => {
    loop.emit({
      type: "enemyStomped",
      enemyId: 77,
      enemyTop,
      enemyKind: "patrol",
      fastFalling: false,
      fromBelow: true,
    });
  };
  const stompPatrol = (enemyTop: number) => {
    loop.emit({
      type: "enemyStomped",
      enemyId: 78,
      enemyTop,
      enemyKind: "patrol",
      fastFalling: false,
    });
  };
  const bouncePadAt = (platformTop: number) => {
    loop.emit({ type: "playerBounced", platformId: 1, platformTop });
  };
  const restart = () => loop.emit({ type: "restart", seed: 1 });
  return {
    step,
    landAt,
    stompBoss,
    hitFromBelow,
    stompPatrol,
    bouncePadAt,
    restart,
    getJumps: () => jumps,
  };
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

  it("holds boss-stomp diagonal knockback briefly, decays smoothly, and clears on wall, landing, or bounce", () => {
    const airAccel = 2200 * 0.85 * fixedStepSeconds;
    const airFriction = 2000 * 0.85 * fixedStepSeconds;
    const h = createHarness();
    h.stompBoss(400, 428, -476);
    // Knockback holds horizontal velocity during all knockbackTicks even with opposing input.
    let state = h.step({ left: true, jumpHeld: false });
    expect(state.vx).toBe(428);
    // Jump-cut stays locked while rising from a boss stomp.
    expect(state.vy).toBeCloseTo(-476 + 1800 * fixedStepSeconds, 5);
    for (let i = 1; i < bossBounceConfig.knockbackTicks; i++) {
      state = h.step({ left: true });
      expect(state.vx).toBe(428);
    }
    // Opposing air control decelerates smoothly instead of snapping to maxHorizontalSpeed.
    const resumed = h.step({ left: true });
    expect(resumed.vx).toBeCloseTo(428 - airAccel, 5);

    // Holding WITH the knockback glides down by air friction rather than snapping to 260.
    const withH = createHarness();
    withH.stompBoss(400, 428, -476);
    for (let i = 0; i < bossBounceConfig.knockbackTicks; i++) {
      withH.step({ right: true });
    }
    const glided = withH.step({ right: true });
    expect(glided.vx).toBeCloseTo(428 - airFriction, 5);

    // Landing immediately clears remaining knockback so player decelerates on the floor.
    const landH = createHarness();
    landH.stompBoss(startBaselineY, 320, -550);
    landH.landAt(startBaselineY);
    const landed = landH.step();
    expect(landed.vx).toBeCloseTo(320 - 2000 * fixedStepSeconds, 5);

    // Bouncy pad clears active knockback immediately.
    const padH = createHarness();
    padH.stompBoss(400, 320, -550);
    padH.bouncePadAt(400);
    const padded = padH.step({ left: true });
    expect(padded.vx).toBeCloseTo(320 - airAccel, 5);

    // Hitting either solid wall BEFORE knockback expires (7 ticks) clears knockback immediately.
    const leftWallH = createHarness();
    leftWallH.stompBoss(400, -3000, -550);
    // 5 ticks at -3000 px/s moves 250 px > (226 - 6 = 220 px), hitting wall while knockback > 0.
    for (let i = 0; i < 4; i++) leftWallH.step();
    const clampedLeft = leftWallH.step();
    expect(clampedLeft.x).toBe(minPlayerX);
    expect(clampedLeft.vx).toBe(0);
    expect(leftWallH.step({ right: true }).vx).toBeGreaterThan(0);

    const rightWallH = createHarness();
    rightWallH.stompBoss(400, 3000, -550);
    for (let i = 0; i < 4; i++) rightWallH.step();
    const clampedRight = rightWallH.step();
    expect(clampedRight.x).toBe(maxPlayerX);
    expect(clampedRight.vx).toBe(0);
    expect(rightWallH.step({ left: true }).vx).toBeLessThan(0);

    // Restart clears active knockback immediately.
    const resetH = createHarness();
    resetH.stompBoss(400, 428, -476);
    resetH.restart();
    expect(resetH.step().vx).toBe(0);
  });

  it("preserves upward position and velocity on fromBelow enemy hits while bouncing on normal stomps", () => {
    const h = createHarness();
    const launched = h.step({ jumpHeld: true, jumpPressed: true });
    h.hitFromBelow(launched.y - 12);
    const next = h.step({ jumpHeld: true });
    expect(next.vy).toBeCloseTo(launched.vy + 1800 * fixedStepSeconds, 5);
    expect(next.y).toBeCloseTo(launched.y + next.vy * fixedStepSeconds, 5);

    // Normal patrol stomp still snaps above enemyTop and launches at stompBounceVelocityPxPerSec.
    const stompH = createHarness();
    stompH.step({ jumpHeld: true, jumpPressed: true });
    stompH.stompPatrol(400);
    const bounced = stompH.step({ jumpHeld: true });
    expect(bounced.vy).toBeCloseTo(-560 + 1800 * fixedStepSeconds, 5);
    expect(bounced.y).toBeCloseTo(400 - 36 + bounced.vy * fixedStepSeconds, 5);
  });
});
