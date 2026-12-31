import {
  fixedStepSeconds,
  maxPlayerX,
  minPlayerX,
  playerBounds,
  rescueInvulnerabilityTicks,
  startBaselineY,
  viewport,
} from "../config";
import { combineUnsubscribes, type EventLoop } from "../events/EventLoop";
import type { Events, InputSnapshot } from "../events/types";

const gravityPxPerSec2 = 1800;
const fastFallGravityMultiplier = 1.8;
const maxFallSpeedPxPerSec = 900;
const maxFastFallSpeedPxPerSec = 1260;
const jumpVelocityPxPerSec = -680;
const bouncyVelocityPxPerSec = -860;
const stompBounceVelocityPxPerSec = -560;
const jumpReleaseVelocityMultiplier = 0.5;
const maxHorizontalSpeedPxPerSec = 260;
const groundAccelPxPerSec2 = 2200;
const groundFrictionPxPerSec2 = 2000;
const airControlFactor = 0.85;
const coyoteDurationTicks = 6;
const jumpBufferDurationTicks = 6;

const emptyInput: InputSnapshot = {
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  fastFall: false,
};

/**
 * Owns player kinematics, coyote time, jump buffering, variable jump height,
 * fast-fall, and solid tower wall clamping. Communicates exclusively via events.
 */
export class Player {
  private x = (viewport.width - playerBounds.width) / 2;
  private y = startBaselineY - playerBounds.height;
  private prevY = this.y;
  private vx = 0;
  private vy = 0;
  private grounded = true;
  private coyoteTicks = coyoteDurationTicks;
  private jumpBufferTicks = 0;
  private jumpCutApplied = false;
  private hasClimbed = false;
  private alive = true;
  private extraLives = 0;
  private invulnerableTicks = 0;
  private input: InputSnapshot = emptyInput;

  /** Subscribe to simulation lifecycle, input, movement, resolution, and render. */
  connect(loop: EventLoop<Events>) {
    return combineUnsubscribes([
      loop.on("restart", () => this.reset(loop)),
      loop.on("inputState", (snapshot) => this.applyInput(snapshot)),
      loop.on("move", () => this.step(loop)),
      loop.on("playerLanded", ({ platformTop }) =>
        this.land(loop, platformTop),
      ),
      loop.on("playerBounced", ({ platformTop }) =>
        this.bounce(loop, platformTop, bouncyVelocityPxPerSec, true),
      ),
      loop.on("enemyStomped", ({ enemyTop }) =>
        this.bounce(loop, enemyTop, stompBounceVelocityPxPerSec, true),
      ),
      loop.on("extraLifeCollected", () => this.collectExtraLife(loop)),
      loop.on("playerRescued", ({ x, y }) => this.rescue(loop, x, y)),
      loop.on("playerDied", () => this.die()),
      loop.on("render", () => this.emitRender(loop)),
    ]);
  }

  /** Reset player state centered on the starting floor with zero extra lives. */
  private reset(loop: EventLoop<Events>) {
    this.x = (viewport.width - playerBounds.width) / 2;
    this.y = startBaselineY - playerBounds.height;
    this.prevY = this.y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.coyoteTicks = coyoteDurationTicks;
    this.jumpBufferTicks = 0;
    this.jumpCutApplied = false;
    this.hasClimbed = false;
    this.alive = true;
    this.extraLives = 0;
    this.invulnerableTicks = 0;
    this.input = emptyInput;
    loop.emit({ type: "livesUpdated", lives: 0 });
  }

  /** Increment held extra lives when the player touches a totem pickup. */
  private collectExtraLife(loop: EventLoop<Events>) {
    this.extraLives++;
    loop.emit({ type: "livesUpdated", lives: this.extraLives });
  }

  /** Spend one extra life to place the player safely with brief invulnerability. */
  private rescue(loop: EventLoop<Events>, x: number, y: number) {
    this.extraLives = Math.max(0, this.extraLives - 1);
    this.x = x;
    this.y = y;
    this.prevY = y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.coyoteTicks = coyoteDurationTicks;
    this.jumpBufferTicks = 0;
    this.jumpCutApplied = false;
    this.invulnerableTicks = rescueInvulnerabilityTicks;
    loop.emit({ type: "livesUpdated", lives: this.extraLives });
    this.emitSettled(loop);
  }

  /** Store the latest input snapshot, buffer fresh jump presses, and cut rising hops. */
  private applyInput(snapshot: Events["inputState"]) {
    this.input = {
      left: snapshot.left,
      right: snapshot.right,
      jumpHeld: snapshot.jumpHeld,
      jumpPressed: snapshot.jumpPressed,
      fastFall: snapshot.fastFall,
    };
    if (snapshot.jumpPressed) {
      this.jumpBufferTicks = jumpBufferDurationTicks;
    }
    if (!snapshot.jumpHeld && this.vy < 0 && !this.jumpCutApplied) {
      this.vy *= jumpReleaseVelocityMultiplier;
      this.jumpCutApplied = true;
    }
  }

  /** Advance one fixed 60 Hz physics tick and emit playerMoved. */
  private step(loop: EventLoop<Events>) {
    if (!this.alive) return;
    // Sample invulnerability before decrementing so all rescueInvulnerabilityTicks are protected.
    const invulnerable = this.invulnerableTicks > 0;
    if (this.invulnerableTicks > 0) this.invulnerableTicks--;
    this.tryJump(loop);
    if (!this.grounded && this.coyoteTicks > 0) this.coyoteTicks--;
    if (this.jumpBufferTicks > 0) this.jumpBufferTicks--;
    this.updateHorizontalVelocity();
    const fastFalling = !this.grounded && this.input.fastFall;
    this.updateVerticalVelocity(fastFalling);
    this.integratePosition();
    this.grounded = false;
    loop.emit({
      type: "playerMoved",
      x: this.x,
      y: this.y,
      prevY: this.prevY,
      vx: this.vx,
      vy: this.vy,
      width: playerBounds.width,
      height: playerBounds.height,
      hasClimbed: this.hasClimbed,
      alive: this.alive,
      fastFalling,
      invulnerable,
      extraLives: this.extraLives,
    });
  }

  /** Launch upward when a buffered jump coincides with ground or coyote time. */
  private tryJump(loop: EventLoop<Events>) {
    const canJump = this.grounded || this.coyoteTicks > 0;
    if (this.jumpBufferTicks <= 0 || !canJump) return;
    this.vy = jumpVelocityPxPerSec;
    this.grounded = false;
    this.coyoteTicks = 0;
    this.jumpBufferTicks = 0;
    this.jumpCutApplied = false;
    this.hasClimbed = true;
    loop.emit({ type: "playerJumped", x: this.x, y: this.y });
  }

  /** Integrate horizontal speed with opposing-input cancellation and air control. */
  private updateHorizontalVelocity() {
    const direction = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const control = this.grounded ? 1 : airControlFactor;
    if (direction !== 0) {
      const accel = groundAccelPxPerSec2 * control * fixedStepSeconds;
      this.vx += direction * accel;
      this.vx = Math.max(
        -maxHorizontalSpeedPxPerSec,
        Math.min(maxHorizontalSpeedPxPerSec, this.vx),
      );
      return;
    }
    const friction = groundFrictionPxPerSec2 * control * fixedStepSeconds;
    if (Math.abs(this.vx) <= friction) {
      this.vx = 0;
    } else {
      this.vx -= Math.sign(this.vx) * friction;
    }
  }

  /** Apply gravity (accelerated during airborne fast-fall) and clamp fall speed. */
  private updateVerticalVelocity(fastFalling: boolean) {
    const gravity = fastFalling
      ? gravityPxPerSec2 * fastFallGravityMultiplier
      : gravityPxPerSec2;
    const terminalSpeed = fastFalling
      ? maxFastFallSpeedPxPerSec
      : maxFallSpeedPxPerSec;
    this.vy = Math.min(this.vy + gravity * fixedStepSeconds, terminalSpeed);
  }

  /** Move player coordinates and clamp cleanly against the solid tower walls. */
  private integratePosition() {
    this.prevY = this.y;
    const nextX = this.x + this.vx * fixedStepSeconds;
    if (nextX <= minPlayerX) {
      this.x = minPlayerX;
      this.vx = 0;
    } else if (nextX >= maxPlayerX) {
      this.x = maxPlayerX;
      this.vx = 0;
    } else {
      this.x = nextX;
    }
    this.y += this.vy * fixedStepSeconds;
  }

  /** Snap player feet onto the landed platform top and refresh coyote time. */
  private land(loop: EventLoop<Events>, platformTop: number) {
    this.y = platformTop - playerBounds.height;
    this.vy = 0;
    this.grounded = true;
    this.coyoteTicks = coyoteDurationTicks;
    this.jumpCutApplied = false;
    this.emitSettled(loop);
  }

  /** Launch player upward from a Bouncy pad or enemy stomp. */
  private bounce(
    loop: EventLoop<Events>,
    surfaceTop: number,
    velocity: number,
    lockJumpCut: boolean,
  ) {
    this.y = surfaceTop - playerBounds.height;
    this.vy = velocity;
    this.grounded = false;
    this.coyoteTicks = 0;
    this.jumpBufferTicks = 0;
    this.jumpCutApplied = lockJumpCut;
    this.hasClimbed = true;
    this.emitSettled(loop);
  }

  /** Emit the settled position snapshot after landing, bounce, or rescue. */
  private emitSettled(loop: EventLoop<Events>) {
    loop.emit({
      type: "playerSettled",
      x: this.x,
      y: this.y,
      height: playerBounds.height,
      vy: this.vy,
      grounded: this.grounded,
      alive: this.alive,
    });
  }

  /** Halt motion when the run ends. */
  private die() {
    this.alive = false;
    this.vx = 0;
    this.vy = 0;
  }

  /** Publish the presentation snapshot for the current frame. */
  private emitRender(loop: EventLoop<Events>) {
    loop.emit({
      type: "renderPlayer",
      x: this.x,
      y: this.y,
      width: playerBounds.width,
      height: playerBounds.height,
      vx: this.vx,
      vy: this.vy,
      grounded: this.grounded,
      alive: this.alive,
      fastFalling: !this.grounded && this.input.fastFall,
      invulnerableTicks: this.invulnerableTicks,
    });
  }
}
