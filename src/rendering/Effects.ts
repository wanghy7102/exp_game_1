interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  life: number;
  gravityScale: number;
}

const maxParticles = 48;
const particleGravityPxPerSec2 = 360;
const defaultShakeFrames = 8;
const defaultShakeStrengthPx = 4;
const defaultBurstLife = 18;
const radialBurstLife = 28;
const radialInnerSpeedRatio = 0.62;
const radialGravityScale = 0.2;
const platformDropSteps = 4;
const platformDropStepTicks = 11;
const platformDropMoveTicks = 4;
const platformDropTicks = platformDropSteps * platformDropStepTicks;
const platformDropDistancePx = 220;
const platformDropOvershootPx = 2;
const platformDropChunkShakePx = 2;
const platformDropChunkShakeFrames = 2;

/**
 * Compute the vertical Y pixel offset for a smoothed robotic 4-step "ka-chunk" drop.
 * Within each 11-tick step, ticks `0..3` ease quadratically into the next notch,
 * tick `4` slams `+2 px` past the lock position with a crisp micro-shake, and
 * ticks `5..10` hold rigidly frozen until the next mechanical drop (`44` ticks total).
 */
function computeRoboticDropOffset(remaining: number): number {
  if (remaining <= 0) return 0;
  const elapsed = platformDropTicks - remaining;
  if (elapsed === 0) return -platformDropDistancePx;
  const stepIndex = Math.floor((elapsed - 1) / platformDropStepTicks);
  const tickInStep = (elapsed - 1) % platformDropStepTicks;
  const stepSize = platformDropDistancePx / platformDropSteps;
  const prevNotch = -Math.round((platformDropSteps - stepIndex) * stepSize);
  const nextNotch = -Math.round((platformDropSteps - stepIndex - 1) * stepSize);
  if (tickInStep < platformDropMoveTicks) {
    const progress = (tickInStep + 1) / (platformDropMoveTicks + 1);
    const eased = progress * progress;
    return Math.round(prevNotch + (nextNotch - prevNotch) * eased);
  }
  if (tickInStep === platformDropMoveTicks) {
    return nextNotch + platformDropOvershootPx;
  }
  return nextNotch;
}

/** Return true when a drop timer sits on a ka-chunk notch-lock impact tick. */
function isDropChunkImpact(remaining: number): boolean {
  const elapsed = platformDropTicks - remaining;
  return (
    elapsed > 0 &&
    (elapsed - 1) % platformDropStepTicks === platformDropMoveTicks
  );
}

/**
 * Own transient dust/spark particles, bounce pad flash timers, and brief
 * screen-shake offsets. Completely suppressed when reducedMotion is enabled.
 */
export class VisualEffects {
  private particles: Particle[] = [];
  private shakeFrames = 0;
  private shakeMaxFrames = defaultShakeFrames;
  private shakeStrength = 0;
  private reducedMotion = false;
  private bounceTimers = new Map<number, number>();
  private platformDropTimers = new Map<number, number>();
  private frameCounter = 0;

  /** Toggle reduced motion, clearing all active particles, drops, and shake immediately. */
  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced) {
      this.particles = [];
      this.shakeFrames = 0;
      this.shakeMaxFrames = defaultShakeFrames;
      this.shakeStrength = 0;
      this.bounceTimers.clear();
      this.platformDropTimers.clear();
    }
  }

  /** Reset all active visual effects on run restart. */
  reset() {
    this.particles = [];
    this.shakeFrames = 0;
    this.shakeMaxFrames = defaultShakeFrames;
    this.shakeStrength = 0;
    this.bounceTimers.clear();
    this.platformDropTimers.clear();
    this.frameCounter = 0;
  }

  /** Emit a small fan of upward/sideways particles unless reducedMotion is active. */
  burst(x: number, y: number, color: number, count: number, speed = 80) {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxParticles) this.particles.shift();
      const spread = count > 1 ? i / (count - 1) - 0.5 : 0;
      this.particles.push({
        x,
        y,
        vx: spread * speed * 2,
        vy: -speed * (0.4 + Math.abs(spread) * 0.5),
        size: i % 2 === 0 ? 4 : 3,
        color,
        life: defaultBurstLife,
        gravityScale: 1,
      });
    }
  }

  /** Append one particle, evicting the oldest entry at the maxParticles cap. */
  private pushParticle(particle: Particle) {
    if (this.particles.length >= maxParticles) this.particles.shift();
    this.particles.push(particle);
  }

  /** Emit a large 360° dual-ring radial starburst unless reducedMotion is active. */
  radialBurst(
    x: number,
    y: number,
    colors: readonly number[],
    count: number,
    speed = 210,
    size = 7,
  ) {
    if (this.reducedMotion || count <= 0 || colors.length === 0) return;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const isOuter = i % 2 === 0;
      const ringSpeed = isOuter ? speed : speed * radialInnerSpeedRatio;
      const color = colors[i % colors.length] ?? 0xffffff;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * ringSpeed,
        vy: Math.sin(angle) * ringSpeed,
        size: isOuter ? size : Math.max(4, size - 2),
        color,
        life: radialBurstLife,
        gravityScale: radialGravityScale,
      });
    }
  }

  /** Trigger a short screen-shake pulse unless reducedMotion is active. */
  shake(strength = defaultShakeStrengthPx, frames = defaultShakeFrames) {
    if (this.reducedMotion || frames <= 0) return;
    const wasIdle = this.shakeFrames <= 0;
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeFrames = Math.max(this.shakeFrames, frames);
    this.shakeMaxFrames = wasIdle
      ? frames
      : Math.max(this.shakeMaxFrames, this.shakeFrames);
  }

  /** Record a short visual compression flash on a Bouncy platform. */
  triggerBounce(platformId: number) {
    if (this.reducedMotion) return;
    this.bounceTimers.set(platformId, 10);
  }

  /** Return remaining bounce flash frames for a platform (0 when idle). */
  bounceFlash(platformId: number): number {
    return this.bounceTimers.get(platformId) ?? 0;
  }

  /** Start a robotic stepped "ka-chunk" drop-in animation for newly unlocked platforms. */
  triggerPlatformDrop(platformIds: readonly number[]) {
    if (this.reducedMotion) return;
    for (const id of platformIds) {
      this.platformDropTimers.set(id, platformDropTicks);
    }
  }

  /** Return vertical Y pixel offset (negative above, `+2` final overshoot) during drop-in. */
  platformDropOffset(platformId: number): number {
    if (this.reducedMotion) return 0;
    return computeRoboticDropOffset(
      this.platformDropTimers.get(platformId) ?? 0,
    );
  }

  /** Decrement all active timers in a map, removing expired entries. */
  private tickTimers(timers: Map<number, number>) {
    for (const [id, frames] of timers) {
      if (frames <= 1) timers.delete(id);
      else timers.set(id, frames - 1);
    }
  }

  /** Advance particle physics, shake timer, bounce flashes, and drop timers by one step. */
  step(dtSeconds = 1 / 60) {
    this.frameCounter++;
    if (this.shakeFrames > 0) this.shakeFrames--;
    if (this.shakeFrames === 0) {
      this.shakeStrength = 0;
      this.shakeMaxFrames = defaultShakeFrames;
    }
    this.tickTimers(this.bounceTimers);
    this.tickTimers(this.platformDropTimers);
    if (!this.reducedMotion) {
      for (const remaining of this.platformDropTimers.values()) {
        if (isDropChunkImpact(remaining)) {
          this.shake(platformDropChunkShakePx, platformDropChunkShakeFrames);
          break;
        }
      }
    }
    this.particles = this.particles.filter((p) => {
      p.life--;
      p.vy += particleGravityPxPerSec2 * p.gravityScale * dtSeconds;
      p.x += p.vx * dtSeconds;
      p.y += p.vy * dtSeconds;
      return p.life > 0;
    });
  }

  /** Return active particles for rendering. */
  getParticles(): readonly Particle[] {
    return this.particles;
  }

  /** Compute deterministic horizontal/vertical camera shake offset in pixels. */
  getShakeOffset(): { readonly x: number; readonly y: number } {
    if (this.reducedMotion || this.shakeFrames <= 0) return { x: 0, y: 0 };
    const signX = this.frameCounter % 2 === 0 ? 1 : -1;
    const signY = this.frameCounter % 3 === 0 ? -1 : 1;
    const scale = this.shakeFrames / Math.max(1, this.shakeMaxFrames);
    return {
      x: Math.round(signX * this.shakeStrength * scale),
      y: Math.round(signY * this.shakeStrength * scale * 0.5),
    };
  }
}
